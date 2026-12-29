const sheetName = 'Sheet1';
const scriptProp = PropertiesService.getScriptProperties();
const requiredHeaders = ['Email', 'Subject', 'Message'];

function initialSetup() {
  const activeSpreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  if (!activeSpreadsheet) {
    throw new Error('Open this script from the spreadsheet before running setup.');
  }
  scriptProp.setProperty('key', activeSpreadsheet.getId());
}

function jsonOutput(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function safeSheetText(value) {
  const text = String(value).trim();
  return /^[=+\-@]/.test(text) ? `'${text}` : text;
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  let lockAcquired = false;

  try {
    lockAcquired = lock.tryLock(10000);
    if (!lockAcquired) {
      throw new Error('Timed out waiting for the spreadsheet lock.');
    }

    const spreadsheetId = scriptProp.getProperty('key');
    if (!spreadsheetId) {
      throw new Error('Run initialSetup before receiving messages.');
    }

    const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
    const sheet = spreadsheet.getSheetByName(sheetName);
    if (!sheet) {
      throw new Error(`The spreadsheet does not contain a "${sheetName}" sheet.`);
    }

    const lastColumn = sheet.getLastColumn();
    if (lastColumn < 1) {
      throw new Error('Add Full Name, Email, Subject, and Message headers to the first row.');
    }

    const headers = sheet.getRange(1, 1, 1, lastColumn).getValues()[0];
    const nameHeader = headers.includes('Full Name')
      ? 'Full Name'
      : headers.includes('Name')
        ? 'Name'
        : null;
    if (!nameHeader || !requiredHeaders.every((header) => headers.includes(header))) {
      throw new Error('The first row must include Full Name, Email, Subject, and Message headers.');
    }

    const parameters = e && e.parameter ? e.parameter : {};
    const name = String(parameters['Full Name'] || parameters.Name || '').trim();
    const email = String(parameters.Email || '').trim();
    const subject = String(parameters.Subject || '').trim();
    const message = String(parameters.Message || '').trim();

    if (!name || !email || !subject || !message) {
      throw new Error('All contact fields are required.');
    }
    if (name.length > 100 || email.length > 254 || subject.length > 150 || message.length > 5000) {
      throw new Error('A contact field exceeds its allowed length.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('The email address is invalid.');
    }

    const values = {
      Name: name,
      'Full Name': name,
      Email: email,
      Subject: subject,
      Message: message
    };
    const newRow = headers.map((header) => {
      if (header === 'Date' || header === 'Timestamp') return new Date();
      return Object.prototype.hasOwnProperty.call(values, header)
        ? safeSheetText(values[header])
        : '';
    });

    const nextRow = sheet.getLastRow() + 1;
    sheet.getRange(nextRow, 1, 1, newRow.length).setValues([newRow]);
    return jsonOutput({ result: 'success', row: nextRow });
  } catch (error) {
    Logger.log(error && error.stack ? error.stack : error);
    return jsonOutput({
      result: 'error',
      error: 'The message could not be saved. Check the form setup and try again.'
    });
  } finally {
    if (lockAcquired) {
      lock.releaseLock();
    }
  }
}
