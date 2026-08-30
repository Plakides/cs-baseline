# Connected GitHub Pages Frontend — Step 7

This is the Step 6 frontend patched to use the deployed private Google Apps Script backend.

## Configured endpoint

`https://script.google.com/macros/s/AKfycby289M6_pwdEy950UUQ7gD5R_5S2JXdd_M3aALhMYJvdmt1s7kD7dDEePpoE4YI3KGc/exec`

The endpoint is public-callable by design but contains no answer key. The private marking data remains in the Google Apps Script project.

## Submission flow

1. Student completes the assessment.
2. Browser POSTs the response payload to Apps Script as `text/plain` using a simple `no-cors` request.
3. Apps Script validates, marks and writes the submission.
4. Browser checks only:
   `?action=status&submission_id=<random UUID>`
   through JSONP.
5. The finish message is shown only after the backend reports `saved: true`.

The status endpoint never returns names, responses, scores, answers or marking keys.

## Before publishing to students

Test all of these once:

1. Open the Apps Script `/exec?action=health` URL in an ordinary browser.
2. Open this site locally through a web server or deploy it to GitHub Pages.
3. Complete one fake Year 7 baseline.
4. Submit.
5. Confirm the student sees:
   `Finished — thank you. Your responses have been saved.`
6. Confirm:
   - one row appears in `Submissions`;
   - 18 rows appear in `Responses`;
   - the same submission ID is used throughout;
   - scores and strands are populated;
   - no answer/score is shown to the student.
7. Submit one fake Year 8 and one fake Year 9 assessment as a final type-coverage check.

## GitHub

Everything in this folder is public-safe.

Do NOT add:
- `KeyData.gs`
- `baseline_y7_key.json`
- `baseline_y8_key.json`
- `baseline_y9_key.json`
- the private Step 7 backend ZIP

Direct student URLs can be:

- `...?year=7`
- `...?year=8`
- `...?year=9`
