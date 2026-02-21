// Система интернационализации (i18n) для AirGap QR Scanner
const translations = {
  ru: {
    // Основные элементы интерфейса
    title: "Сканер QR-кодов AirGap",
    scanButton: "Сканировать",
    stopButton: "Остановить",
    decodeButton: "Декодировать транзакцию",

    // QR Scanner
    qrScanner: {
      noLibrary: "⚠️ Не подключена библиотека jsQR!",
      scanningImpossible: "Сканирование невозможно, введите данные вручную:",
      scanningStopped: "⚠️ Сканирование остановлено!",
      qrRecognized: "✅ QR-код распознан!",
      content: "Содержимое:",
      cameraError: "Ошибка"
    },

    // Результаты декодирования
    decode: {
      result: "📋 Результат декодирования:",
      type: "Тип:",
      typeNotDefined: "Не определён!",

      // Поля транзакции
      sender: "Отправитель:",
      recipient: "Получатель:",
      amount: "Сумма:",
      contractAddress: "Адрес контракта:",
      allowTo: "Кому разрешаем:",
      allowFrom: "От кого разрешаем:",

      // Типы транзакций
      contractCall: "Contract Call",
      nativeTransfer: "Native Transfer",

      // Дополнительные поля
      fee: "Fee:",
      gasLimit: "Лимит Газа:",
      gasPrice: "Цена Газа:",
      minerTip: "чаевые майнеру",
      operation: "Operation:",
      fingerprint: "Fingerprint:",

      // Дополнительная информация
      showFullData: "📄 Показать все данные",

      // Токены и контракты
      unknownToken: "&lt;неизвестный токен&gt;",
      unknownContract: "Неизвестный контракт",
      unknownContractWarning: "Неизвестный контракт! Предположительная разрядность токена 18",
      unlimited: "&lt;без ограничений&gt;"
    },

    // Описания функций смарт-контрактов
    contractFunctions: {
      "transfer": "Перевод токенов",
      "approve": "Разрешение адресу распоряжаться токенами",
      "transferFrom": "Позволяет третьей стороне перевести токены от одного адреса к другому, если первый адрес заранее сделал approve.",
      "mint": "Создать (выпустить) новые токены.",
      "burn": "Уничтожить часть токенов, уменьшив общее предложение.",
      "increaseAllowance": "Увеличить разрешение (allowance) для стороннего адреса (спендера)"
    },

    // Ошибки
    errors: {
      notSummary: "❌ Ошибка: summary пуст или отсутствует",
      decodingError: "❌ Ошибка: "
    }
  },

  en: {
    // Main interface elements
    title: "AirGap QR Scanner",
    scanButton: "Scan",
    stopButton: "Stop",
    decodeButton: "Decode Transaction",

    // QR Scanner
    qrScanner: {
      noLibrary: "⚠️ jsQR library not loaded!",
      scanningImpossible: "Scanning is impossible, enter data manually:",
      scanningStopped: "⚠️ Scanning stopped!",
      qrRecognized: "✅ QR code recognized!",
      content: "Content:",
      cameraError: "Error"
    },

    // Decoding results
    decode: {
      result: "📋 Decoding Result:",
      type: "Type:",
      typeNotDefined: "Not defined!",

      // Transaction fields
      sender: "From:",
      recipient: "To:",
      amount: "Amount:",
      contractAddress: "Contract Address:",
      allowTo: "Allow To:",
      allowFrom: "Allow From:",

      // Transaction types
      contractCall: "Contract Call",
      nativeTransfer: "Native Transfer",

      // Additional fields
      fee: "Fee:",
      gasLimit: "Gas Limit:",
      gasPrice: "Gas Price:",
      minerTip: "miner tip",
      operation: "Operation:",
      fingerprint: "Fingerprint:",

      // Additional information
      showFullData: "📄 Show full data",

      // Tokens and contracts
      unknownToken: "&lt;unknown token&gt;",
      unknownContract: "Unknown contract",
      unknownContractWarning: "Unknown contract! Assumed token decimals: 18",
      unlimited: "&lt;unlimited&gt;"
    },

    // Smart contract function descriptions
    contractFunctions: {
      "transfer": "Transfer tokens",
      "approve": "Approve address to spend tokens",
      "transferFrom": "Allows a third party to transfer tokens from one address to another, provided the first address has previously approved it.",
      "mint": "Create (mint) new tokens.",
      "burn": "Burn tokens, reducing the total supply.",
      "increaseAllowance": "Increase allowance for a third-party address (spender)"
    },

    // Errors
    errors: {
      notSummary: "❌ Error: summary is empty or missing",
      decodingError: "❌ Error: "
    }
  }
};

/**
 * Функция перевода
 * @param {string} key - Ключ перевода в формате 'section.subsection.key'
 * @returns {string} - Переведенная строка или ключ, если перевод не найден
 */
function t(key) {
  const keys = key.split('.');
  let value = translations[getCurrentLanguage()];

  for (const k of keys) {
    value = value?.[k];
    if (value === undefined) break;
  }

  return value !== undefined ? value : key;
}

/**
 * Обновление всех текстов на странице при смене языка
 */
function updatePageLanguage() {
  document.querySelectorAll('[data-i18n]').forEach(element => {
    const key = element.getAttribute('data-i18n');
    const translation = t(key);

    element.textContent = translation;
  });
}

/**
 * Получить текущий язык
 * @returns {string} - Код текущего языка
 */
function getCurrentLanguage() {
  return document.documentElement.lang;
}

// Инициализация языка при загрузке страницы
// Текущий язык 'en' | 'ru' берем из document.documentElement.lang
document.addEventListener('DOMContentLoaded', (event) => {
  const langSelect = document.getElementById('lang-select');
    if (langSelect) {
      // 1. Устанавливаем значение селекта равным атрибуту lang тега <html>
      langSelect.value = document.documentElement.lang;

      // 2. Вручную генерируем событие 'change'
      const event = new Event('change', { bubbles: true });
      langSelect.dispatchEvent(event);
    }
});

document.body.addEventListener('change', (event) => {
  if (event.target.id === 'lang-select') {
    document.documentElement.lang = event.target.value;
    // Обновляем интерфейс
    updatePageLanguage();
  }
});