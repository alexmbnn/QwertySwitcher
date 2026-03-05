// ═══════════════════════════════════════════════════════════════════════
// QwertySwitcher — Code Integrity Check
// Проверяет что код не был модифицирован после сборки
// ═══════════════════════════════════════════════════════════════════════

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// ─── WATERMARK (скрытая метка для детекта пиратских копий) ──────────
// Эта строка должна присутствовать в оригинальном коде.
// Если кто-то модифицирует код — может случайно удалить её.
const WATERMARK = 'QS2026-AUTHENTIC-BUILD-f8e3a4c2d1b9';

/**
 * Проверить наличие watermark в main.cjs
 * Это НЕ криптографическая защита, но помогает детектить простые модификации
 */
function checkWatermark() {
  try {
    // Читаем main.cjs (НЕ integrity-check.cjs — иначе проверка бессмысленна)
    const mainPath = path.join(__dirname, 'main.cjs');
    const mainCode = fs.readFileSync(mainPath, 'utf8');
    if (!mainCode.includes(WATERMARK)) {
      return false;
    }
    return true;
  } catch (e) {
    return false;
  }
}

/**
 * Вычислить SHA256 хеш файла
 */
function getFileHash(filePath) {
  try {
    const content = fs.readFileSync(filePath);
    return crypto.createHash('sha256').update(content).digest('hex');
  } catch (e) {
    return null;
  }
}

/**
 * Проверить целостность критических файлов
 * ВАЖНО: expectedHashes заполняется при сборке (см. build-secure.sh)
 */
const EXPECTED_HASHES = {
  // Заполняется автоматически при сборке
  // 'preload.cjs': 'abc123...',
  // Для dev-режима всегда true
};

function checkFileIntegrity() {
  // В dev-режиме пропускаем проверку
  if (process.env.NODE_ENV === 'development') {
    return true;
  }

  // Если хеши не заполнены — значит это dev или первый запуск
  if (Object.keys(EXPECTED_HASHES).length === 0) {
    console.log('[Integrity] Хеши не заполнены, пропускаю проверку');
    return true;
  }

  for (const [file, expectedHash] of Object.entries(EXPECTED_HASHES)) {
    const filePath = path.join(__dirname, file);
    const actualHash = getFileHash(filePath);
    
    if (actualHash !== expectedHash) {
      console.error('[Integrity] FAIL: ' + file);
      console.error('  Expected: ' + expectedHash);
      console.error('  Actual:   ' + actualHash);
      return false;
    }
  }

  return true;
}

/**
 * Главная проверка целостности
 */
function verifyIntegrity() {
  const watermarkOk = checkWatermark();
  const filesOk = checkFileIntegrity();

  if (!watermarkOk) {
    console.warn('[Integrity] ⚠️  Watermark отсутствует — возможна модификация');
  }

  if (!filesOk) {
    console.error('[Integrity] ❌ Проверка целостности FAILED');
    return false;
  }

  console.log('[Integrity] ✅ Проверка пройдена');
  return true;
}

module.exports = {
  verifyIntegrity,
  checkWatermark,
  WATERMARK,
};