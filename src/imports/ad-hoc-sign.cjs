mbnn@MacBook-Air-MBNN QwertySwitcher % cat scripts/ad-hoc-sign.cjs
// ═══════════════════════════════════════════════════════════════════════
// QwertySwitcher — Ad-hoc Code Signing (afterPack hook)
// ═══════════════════════════════════════════════════════════════════════
//
// Подписывает .app ad-hoc идентификатором (-s -) после того,
// как electron-builder создаёт структуру .app, но ДО упаковки в DMG.
//
// Что даёт ad-hoc подпись (vs unsigned):
//   + macOS не показывает «приложение повреждено»
//   + Accessibility разрешение сохраняется между перезапусками
//   + Пользователь может открыть через ПКМ > Открыть (вместо xattr -cr)
//   + uiohook-napi и osascript работают без ограничений
//   - Gatekeeper всё ещё блокирует (ожидаемо без Developer ID)
//   - Нотаризация невозможна (нужен сертификат + hardened runtime)
//
// Используется БЕЗ hardened runtime — entitlements не нужны,
// нативные модули (uiohook-napi) и JIT (V8) работают без ограничений.
//
// electron-builder.yml:
//   afterPack: ./scripts/ad-hoc-sign.cjs
// ═══════════════════════════════════════════════════════════════════════

const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

exports.default = async function afterPack(context) {
  // Только macOS
  if (context.electronPlatformName !== 'darwin') {
    return;
  }

  const appName = context.packager.appInfo.productFilename;
  const appPath = path.join(context.appOutDir, appName + '.app');

  if (!fs.existsSync(appPath)) {
    console.error('[Ad-hoc Sign] App not found:', appPath);
    return;
  }

  console.log('');
  console.log('[Ad-hoc Sign] ═══════════════════════════════════════');
  console.log('[Ad-hoc Sign] Signing:', appPath);
  console.log('[Ad-hoc Sign] Identity: ad-hoc (-)');
  console.log('');

  try {
    // ─── Шаг 1: Подписать все вложенные фреймворки/хелперы ───────
    // --deep подписывает рекурсивно: Electron Framework, helpers, native modules
    // --force перезаписывает любые существующие подписи
    // -s - = ad-hoc identity (self-signed, без сертификата)
    execSync(
      'codesign --force --deep -s - "' + appPath + '"',
      { stdio: 'inherit' }
    );

    // ─── Шаг 2: Верификация подписи ─────────────────────────────
    console.log('');
    console.log('[Ad-hoc Sign] Verifying signature...');

    const verifyResult = execSync(
      'codesign --verify --verbose "' + appPath + '" 2>&1',
      { encoding: 'utf-8' }
    ).trim();

    if (verifyResult) {
      console.log('[Ad-hoc Sign]', verifyResult);
    }

    // Показать информацию о подписи
    const signInfo = execSync(
      'codesign -dvv "' + appPath + '" 2>&1 | grep -E "Signature|Authority|TeamIdentifier|CDHash"',
      { encoding: 'utf-8' }
    ).trim();

    if (signInfo) {
      console.log('[Ad-hoc Sign] Signature details:');
      signInfo.split('\n').forEach(function(line) {
        console.log('[Ad-hoc Sign]   ' + line.trim());
      });
    }

    console.log('');
    console.log('[Ad-hoc Sign] Ad-hoc signing complete');
    console.log('[Ad-hoc Sign] ═══════════════════════════════════════');
    console.log('');

  } catch (err) {
    // Ad-hoc подпись может не работать на Linux/Windows CI
    // или при сборке на машине без codesign.
    // Не фатально — приложение будет работать без подписи (как раньше).
    console.error('');
    console.error('[Ad-hoc Sign] WARNING: codesign failed:', err.message);
    console.error('[Ad-hoc Sign] App will run unsigned (Gatekeeper: xattr -cr required)');
    console.error('[Ad-hoc Sign] This is expected on non-macOS build machines.');
    console.error('');
  }
};
mbnn@MacBook-Air-MBNN QwertySwitcher % 