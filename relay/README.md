# Optional feedback server

LiftLog runs on GitHub Pages. Its workout builder, local review and copyable ChatGPT
prompt work without a server. This separate [Cloudflare Worker](https://developers.cloudflare.com/workers/)
lets a single owner request feedback inside the app via the
[OpenAI Responses API](https://developers.openai.com/api/docs/guides/text).

## Before deploying

Each successful API call can incur costs under a separate OpenAI API billing account.
Check the [API quickstart](https://developers.openai.com/api/docs/quickstart) for setup.
Choose a text model available to your project. Keep its key in the Worker's secret
store. Never paste the key into LiftLog, a URL, a repository, a command argument or a chat.
Use separate credentials for this server and your GitHub repository.

Use a trusted computer and a Cloudflare account. Start in this relay directory.
Review the origin in `wrangler.jsonc` and use your own site origin without a path
or trailing slash. The browser origin applies to all Pages projects on that host.
The server separately requires a private access code.

1. Create a random access code in a password manager with at least 32 and up to 128
   characters using only letters, digits, underscores or hyphens. Save it there.
2. From the relay directory, run the following commands. Enter the OpenAI API key,
   chosen model ID and independent access code at the respective secret prompts.
   The endpoint refuses requests until all settings are in place.

```sh
npx wrangler login
npx wrangler deploy
npx wrangler secret put OPENAI_API_KEY
npx wrangler secret put OPENAI_MODEL
npx wrangler secret put REVIEW_CODE
```

3. In LiftLog open **Settings → Workout feedback → Connect a private OpenAI server**.
   Enter the deployed HTTPS URL ending in `/review` and tap **Save address**.
4. Open a session, tap **Review workout**, read or edit the preview, then expand
   **Ask via OpenAI API**. Check the hostname, enter the access code from your
   password manager and tap **Send preview for feedback**. This sends the displayed
   text to the server, which forwards it to OpenAI. The app shows the response as
   plain text until you close the review. It never edits a workout or plan.

## Privacy and limits

Only the server URL is remembered on the device. The access code authorizes billable
requests, so protect it and rotate it if exposed. Clear the URL to disconnect a device.
To disable the service for everyone, delete the Worker or revoke its key. Avoid enabling
request-body or authorization-header logging. The server requests `store: false`.
[OpenAI data handling policies](https://developers.openai.com/api/docs/guides/your-data)
still apply. The server limits input to 5,000 characters, output to 900 tokens and uses
a [rate limit](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
of four requests per minute per location. This is not a billing cap.

The included tests simulate the Worker, the rate limiter and the OpenAI response.
See [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/)
for secret management and [OpenAI key safety](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety)
for key handling.
