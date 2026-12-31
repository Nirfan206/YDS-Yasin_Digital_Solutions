# YDS launch preview

This is a public static site. Anyone with its URL can see the public pages.
Use synthetic data and test accounts. Never enter production credentials.

## Render Dashboard

1. Choose New → Blueprint and connect Nirfan206/YDS-Yasin_Digital_Solutions.
2. Select feature/yds-render-launch-preview and set Blueprint Path to
   `render.preview.yaml`. Give the Blueprint a new name. Review the proposed
   changes. Only one new static site called `yds-launch-preview` should appear.
   Do not apply a plan that updates any existing service.
3. Supply `VITE_API_URL` as the HTTPS origin of an isolated YDS test API
   without a trailing slash or /api. This public value is bundled into JavaScript.
   The Blueprint creates no API or database. Confirm that the test API uses
   separate data, credentials, signing keys and storage. The build rejects
   known production origins but cannot identify every alias or shared database.
4. Apply the Blueprint. If needed, choose Manual Deploy → Deploy latest commit.
   Allow the assigned HTTPS site origin in the test API's CLIENT_ORIGIN list.
   Do not edit the production API. Wait for Live, then open the assigned
   onrender.com URL. Verify /services, /internships and /login with test data.
5. To restore launch checks, set YDS_TEMPORARY_LAUNCH_BYPASS to "0" in
   render.preview.yaml on this branch, sync the Blueprint and rebuild.
   Remove the preview service when testing is complete.

## Build and verification

The root directory is client. Render runs
`npm ci --include=dev && npm run build:preview-testing` and publishes dist.
The bypass requires preview-testing mode, the exact value 1, Render static
service metadata, the expected branch and service, and a matching browser
origin. Custom domains do not qualify. Normal builds and development servers
use the original launch logic. Browser parameters cannot enable testing.

For isolated Chrome checks use the existing playwright-core test setup.
Simulate Render metadata with the service and branch above, RENDER=true,
RENDER_SERVICE_TYPE=static, RENDER_EXTERNAL_HOSTNAME=yds-launch-preview-fixture.onrender.com,
VITE_API_URL=https://test-api.invalid and YDS_TEMPORARY_LAUNCH_BYPASS=1.
Build the preview and run launch-testing.test.cjs, experience.test.cjs and
motion.test.cjs with Node and the --preview-testing argument from client.
Rebuild with npm run build and run without that argument to check production.
The browser fixtures intercept API calls and simulate origins. They cannot
verify a deployed API's CORS configuration or real account data.
