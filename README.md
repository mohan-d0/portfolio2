# Personal Portfolio Website

Responsive single-page personal portfolio built with HTML, CSS, and JavaScript, featuring an interactive About section, Services grid, project showcase, and an optional Google Sheets-connected contact form.

## Folder Structure

```text
01-portfolio-greatstack/
├── index.html
├── style.css
├── script.js
├── server.js
├── package.json
├── google-apps-script.gs
├── .gitignore
├── README.md
├── test/
│   └── server.test.js
└── images/
    └── user.jpg
```

## Run and test

Requires Node.js 18 or later. From this folder run:

```sh
npm start
```

Then open `http://localhost:3002`. The Node server serves the portfolio and proxies contact submissions so the browser can verify the Google Apps Script JSON response without `no-cors`. Run `npm test` for the contact API tests. The profile photo is `images/user.jpg`; project illustrations are CSS-based.

## Enable contact submissions

The contact form collects Full Name, Email, Subject, and Message. Its on-page notification reports sending, confirmed success, or an error. To save submissions to a Google Sheet:

1. Create a sheet with a tab named `Sheet1` and put `Timestamp`, `Full Name`, `Email`, `Subject`, and `Message` in row 1. The script also supports the older `Date` and `Name` headers.
2. In that spreadsheet, open **Extensions → Apps Script** and paste in `google-apps-script.gs`.
3. Run `initialSetup()` once and approve the requested spreadsheet permissions.
4. Deploy or update the web app to execute as you and allow public access, then deploy a new version.
5. The server uses the provided web app URL by default. To override it in the hosting environment, set `GOOGLE_APPS_SCRIPT_URL` to your deployed URL ending in `/exec`.
6. Restart/redeploy the Node server, submit a test message, and confirm a new row appears in `Sheet1`.

The deployed web app must be able to access the spreadsheet. The supplied URL currently responds to POST with an HTML permission error rather than the expected JSON response, so the form correctly reports failure until the Apps Script spreadsheet permissions/deployment are fixed. Check the sheet for the labeled `Portfolio Integration Test` submission used during endpoint verification; remove it if it appears.

The page currently displays delivery notifications on the website; email alerts to the portfolio owner are not configured. Since this project now includes a Node proxy, production hosting must support a Node server (a static-only host requires a serverless proxy instead).
