# Analytics setup (GoatCounter)

The site sends one cookie-free pageview per page load to GoatCounter with its own small beacon
(`src/analytics/`), and shows a public reader count in the masthead. No consent banner is needed.
The site code is `GOATCOUNTER` in `src/config.ts` (currently `varunnn`); an empty string turns
analytics and the count off. `COUNTER_MIN` (50) is the count below which nothing is shown.

## Steps
1. Sign up at https://www.goatcounter.com and create the site. The code is the subdomain (`varunnn` gives `varunnn.goatcounter.com`).
2. In the dashboard, open Settings and turn on **Allow adding visitor counts on your website**. Without it the masthead count stays hidden.
3. Send the site code to whoever maintains the site (already set to `varunnn`; change `GOATCOUNTER` if it ever differs).
4. Open the site once with `?notrack` on each of your devices and browsers (for example `https://varunkumarsaxena.tech/?notrack`). This sets `localStorage['skipgc'] = 't'`, so your own visits are not counted. Clearing site data undoes it.
5. Send links to prospects as `varunkumarsaxena.tech/?r=acme-01` (letters, digits and dashes, up to 40 characters). Use the company or a code (`acme`, `acme-01`); do not put people's names in slugs. The slug is sent to GoatCounter as the campaign, then removed from the address bar so a re-shared link does not keep attributing visits.

## Where to look in GoatCounter
- Prospect links: the **Campaigns** widget (name = the slug); the slug is also sent as `ref`, so check **Referrers** too.
- Events: the Events are listed with the pages, with names like `click-project-argoes`, `click-resume`, `click-write-review`, `click-print`, `click-pdf`, `click-fly-through`. Tick "Show events" or open the Events view in the dashboard.

## What is never counted
localhost, headless/automated browsers (`navigator.webdriver`), prerendered pages, and any browser with the `skipgc` flag.

## Checking the masthead locally
Count lookups are skipped on localhost. Use `http://localhost:5391/?fakecount=1234` on a local server to preview the display (the parameter is ignored on the real domain).

## Cached counts
GoatCounter caches the counter for up to four hours, so the number lags a little.
