# Corridor One X UI review

Compare `ruban-ui-testing` with `feat/ui-redesign`. The working copy includes the new materials, Market and RFQ changes. Wallet and Passport are visual references.

## Hands-on review

Follow [Running it locally](../../README.md#running-it-locally) to use the app with a local backend and test accounts. Run the frontend with `npm run dev` from `frontend/`. Open [the local dashboard](http://localhost:3000/dashboard). Use a buyer account or switch a dual-role account to Buying. Check both Daybreak and Night Passage at desktop and phone widths.

1. Reload Buyer Home. During loading, the shared route should say Home and the dedicated buying route should say Buyer Home. Inspect active navigation, secondary labels and the boundary between the cover and metrics.
2. Open New RFQ. Change Rice to Wheat or Spices. The example changes while any entered name stays in place. In a test draft, check that all quality limits are reachable without paging.
3. In Market, open Filters, choose a category and an origin, then apply. Browse a lot with multiple specifications and certificates. The content scrolls inside the panel. The quote stays visible. Unverified viewers should see locked files.
4. Open the second lot in a list, select Compare and change the comparison partner. Close with the X, return to the selected lot and reopen Compare. Both lots should still be selected. A new search clears the pair. The selection lasts only in the current Market session.
5. In Selling, check listing filters, listing quality fields, certificates, quotation details and shipping files. Open a document and check that individual PDF pages still work. Compare the screens with Wallet and Passport.

## Repeatable browser checks with sample data

Use two terminals at the repository root. The scripts supply their own accounts and intercept API calls. Port 3389 is reserved for the Market test's temporary catalogue server. This setup is for the automated checks only.

In the first terminal, build and start the isolated frontend.

```sh
cd frontend
npm ci
export API_PROXY_TARGET=http://127.0.0.1:3389
npm run build && npm start -- -H 127.0.0.1 -p 3378
```

In the second terminal, use Python 3.11 or later and run the focused checks. The screenshot directories are outside the checkout.

```sh
qa=$(mktemp -d)
python3 -m venv "$qa/venv"
. "$qa/venv/bin/activate"
python -m pip install playwright
python -m playwright install chromium
export ORIGIN=http://127.0.0.1:3378
export LISTINGS_TEST_ORIGIN="$ORIGIN" SELLER_TEST_ORIGIN="$ORIGIN" PROFILE_TEST_ORIGIN="$ORIGIN"
export WALLET_TEST_ORIGIN="$ORIGIN" PASSPORT_TEST_ORIGIN="$ORIGIN"
cd docs/testing
mkdir -p "$qa/market" "$qa/home" "$qa/rfq"
echo "$qa"
MARKET_SHOTS="$qa/market" python buyer_market.py
BUYER_SHOTS="$qa/home" python buyer_home.py
BUYER_SHOTS="$qa/rfq" python buyer_workspace.py
```

For wider coverage, continue in the second terminal.

```sh
for test in seller_home listings listing_editor quotations seller_shipping business_profile wallet passport admin_workspace
do
  python "$test.py" || break
done
```

Stop the test server with Ctrl+C when finished. For hands-on review, start a new terminal without the test proxy setting.
