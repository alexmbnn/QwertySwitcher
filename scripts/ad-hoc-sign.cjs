// ═══════════════════════════════════════════════════════════════════════
// QwertySwitcher — Ad-hoc Code Signing (afterPack hook)
// ═══════════════════════════════════════════════════════════════════════
//
// Подписывает .app ad-hoc идентификатором (-s -) после того,
// как electron-builder создаёт структуру .app, но ДО упаковки в DMG.
//
// Стратегия: inside-out signing (правильный порядок для macOS)
//   1. Нативные .node модули
//   2. .dylib библиотеки
//   3. Вложенные бинарники (crashpad и пр.)
//   4. Electron Framework (внутренности → внешняя оболочка)
//   5. Helper-приложения (внутри Contents/Frameworks/)
//   6. Главный бандл .app
//
// Что даёт ad-hoc подпись (vs unsigned):
//   + macOS не показывает «приложение повреждено»
//   + Accessibility разрешение сохраняется между перезапусками
//   + Пользователь может открыть через ПКМ → «Открыть»
//   + uiohook-napi и osascript работают без ограничений
//   - Gatekeeper всё ещё блокирует (ожидаемо без Developer ID)
//   - Нотаризация невозможна (нужен сертификат + hardened runtime)
//
// Используется БЕЗ hardened runtime — entitlements не нужны.
// Собирать ОТДЕЛЬНЫЕ DMG для arm64 и x64, НЕ universal.
//
// electron-builder.yml:
//   afterPack: ./scripts/ad-hoc-sign.cjs
// ═══════════════════════════════════════════════════════════════════════

const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

/**
 * Подписать один файл/бандл.
 * --force: перезаписать существующую подпись
 * -s -  : ad-hoc identity
 * Без --deep: подписываем сами в правильном порядке (inside-out)
 */
function signTarget(target) {
  if (!fs.existsSync(target)) return;
  execSync(`codesign --force -s - "${target}"`, { stdio: 'inherit' });
}

/**
 * Найти файлы по паттерну и подписать каждый.
 * @param {string} appPath  - путь к .app
 * @param {string} findArgs - аргументы для find после пути
 */
function signFound(appPath, findArgs) {
  try {
    const out = execSync(
      `find "${appPath}" ${findArgs} 2>/dev/null`,
      { encoding: 'utf-8' }
    ).trim();
    if (!out) return;
    for (const f of out.split('\n').filter(Boolean)) {
      signTarget(f);
    }
  } catch (e) {
    // find вернул ненулевой код (ничего не найдено) — не страшно
  }
}

exports.default = async function afterPack(context) {
  // Только macOS
  if (context.electronPlatformName !== 'darwin') {
    return;
  }

  const appName = context.packager.appInfo.productFilename;
  const appPath = path.join(context.appOutDir, appName + '.app');

  if (!fs.existsSync(appPath)) {
    console.error('[Ad-hoc Sign] ⚠️  App not found:', appPath);
    return;
  }

  const arch = context.arch; // 0=x64, 1=arm64, 3=universal

  console.log('');
  console.log('[Ad-hoc Sign] ═══════════════════════════════════════════');
  console.log('[Ad-hoc Sign] App:      ' + appPath);
  console.log('[Ad-hoc Sign] Identity: ad-hoc (-)');
  console.log('[Ad-hoc Sign] Strategy: inside-out');
  console.log('');

  try {

    // ─── Шаг 1: Нативные .node модули ────────────────────────────
    console.log('[Ad-hoc Sign] [1/6] Signing .node native modules...');
    signFound(appPath, '-name "*.node" -type f');

    // ─── Шаг 2: .dylib библиотеки ────────────────────────────────
    console.log('[Ad-hoc Sign] [2/6] Signing .dylib libraries...');
    signFound(appPath, '-name "*.dylib" -type f');

    // ─── Шаг 3: Вложенные бинарники (crashpad и пр.) ─────────────
    console.log('[Ad-hoc Sign] [3/6] Signing embedded helpers (crashpad etc.)...');
    signFound(appPath, '-name "chrome_crashpad_handler" -type f');
    signFound(appPath, '-name "chrome_helper" -type f');

    // ─── Шаг 4: Electron Framework (inside → outside) ────────────
    console.log('[Ad-hoc Sign] [4/6] Signing Electron Framework...');
    const fwBase = path.join(appPath, 'Contents', 'Frameworks', 'Electron Framework.framework');
    const fwVersionA = path.join(fwBase, 'Versions', 'A');

    if (fs.existsSync(fwVersionA)) {
      // Сначала внутренние библиотеки
      signFound(
        path.join(fwVersionA, 'Libraries'),
        '-name "*.dylib" -type f'
      );
      // Потом вложенные .framework (XPC Services и т.п.)
      signFound(
        path.join(fwVersionA, 'XPCServices'),
        '-name "*.xpc" -type d'
      );
      // Основной бинарь фреймворка
      const fwBinary = path.join(fwVersionA, 'Electron Framework');
      signTarget(fwBinary);
    }
    // Подписать ВСЕ .framework бандлы в Contents/Frameworks/
    signFound(
      path.join(appPath, 'Contents', 'Frameworks'),
      '-name "*.framework" -type d -maxdepth 1'
    );

    if (fs.existsSync(fwVersionA)) {
      // Сначала внутренние библиотеки
      signFound(
        path.join(fwVersionA, 'Libraries'),
        '-name "*.dylib" -type f'
      );
      // Потом вложенные .framework (XPC Services и т.п.)
      signFound(
        path.join(fwVersionA, 'XPCServices'),
        '-name "*.xpc" -type d'
      );
      // Основной бинарь фреймворка
      const fwBinary = path.join(fwVersionA, 'Electron Framework');
      signTarget(fwBinary);
    }
    // Подписать сам .framework бандл
    if (fs.existsSync(fwBase)) {
      signTarget(fwBase);
    }

    // ─── Шаг 5: Helper-приложения ────────────────────────────────
    console.log('[Ad-hoc Sign] [5/6] Signing Helper apps...');
    signFound(
      path.join(appPath, 'Contents', 'Frameworks'),
      '-name "*.app" -type d'
    );

    // ─── Шаг 6: Главный бандл .app ───────────────────────────────
    console.log('[Ad-hoc Sign] [6/6] Signing main app bundle...');
    signTarget(appPath);

    // ─── Верификация ─────────────────────────────────────────────
    console.log('');
    console.log('[Ad-hoc Sign] Verifying signature...');

    const verifyResult = execSync(
      `codesign --verify --verbose "${appPath}" 2>&1`,
      { encoding: 'utf-8' }
    ).trim();

    if (verifyResult) {
      verifyResult.split('\n').forEach(function(line) {
        console.log('[Ad-hoc Sign]   ' + line.trim());
      });
    }

    // Детали подписи
    const signInfo = execSync(
      `codesign -dvv "${appPath}" 2>&1 | grep -E "Signature|Authority|TeamIdentifier|CDHash"`,
      { encoding: 'utf-8' }
    ).trim();

    if (signInfo) {
      console.log('[Ad-hoc Sign] Signature info:');
      signInfo.split('\n').forEach(function(line) {
        console.log('[Ad-hoc Sign]   ' + line.trim());
      });
    }

    console.log('');
    console.log('[Ad-hoc Sign] ✅ Ad-hoc signing complete!');
    console.log('[Ad-hoc Sign] ═══════════════════════════════════════════');
    console.log('');
    console.log('[Ad-hoc Sign] 💡 После установки DMG пользователю нужно:');
    console.log('[Ad-hoc Sign]    ПКМ → «Открыть» (первый запуск)');
    console.log('[Ad-hoc Sign]    или: sudo xattr -cr "/Applications/' + appName + '.app"');
    console.log('');

  } catch (err) {
    console.error('');
    console.error('[Ad-hoc Sign] ⚠️  WARNING: codesign failed:', err.message);
    console.error('[Ad-hoc Sign]    App will run unsigned.');
    console.error('[Ad-hoc Sign]    Workaround: sudo xattr -cr "/Applications/' + appName + '.app"');
    console.error('');
  }
};