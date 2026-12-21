# Bakery Labels

A simple web app for making food labels for a Massachusetts home bakery (a "residential kitchen" with a local Board of Health permit). It runs in the phone's browser, can be added to the home screen as an app icon, works without internet, and saves everything on the device.

## What it does

- **Bakery info, typed once:** name, address and (optional) phone go on every label.
- **Labels for each recipe:** name of the baked good, ingredients heaviest first (with "Up" and "Down" buttons to reorder), allergens, net weight, a date ("Best by", "Made on", both or none) and an optional storage note.
- **Make a label from a recipe:** copy a recipe from any website (from Pinterest, open the pin's recipe page first), paste it in, and the app fills in the recipe name and ingredient list. It keeps the recipe's order and shows each recipe amount, so she can put the heaviest first; the label is flagged until she confirms the order. This runs only on the device: nothing is sent anywhere.
- **Allergen help:** reads the ingredient words and suggests which of the nine major allergens to check (for example "butter" means milk, "flour" means wheat, "pecans" means tree nuts: pecans). It also reminds you to read packages for things like chocolate chips and sprinkles. You still decide; nothing is checked without you.
- **"Contains:" line** built from the checked allergens, naming the exact nut, fish or shellfish.
- **A live preview** and a "Before you print" list of anything missing.
- **One button for her sheets:** "Make a sheet of these labels (PDF)" on each label makes a full sheet of 12 for her Avery 5294 round labels, dated today. On a phone it opens the share menu, where she taps Print.
- **Printing on sticker sheets** at home, with: how many of each label, a partly used sheet (skip stickers already used), a test page for plain paper, and arrow buttons to move everything by 1/32 inch.
- **For Staples or another print shop:** a print-ready PDF of the sheet, a PDF with one label per page at exact size, or a 300 dpi picture of one label.
- **Backup file** to save or move labels, since they live only on the device.
- **A big Back button and a Home button** at the top of every screen. Back returns to the screen before (the phone's own back button or swipe does the same where the phone offers one).
- **Big buttons, large text** (with a "Make text bigger" button), strong contrast, labels on every field, and keyboard and screen-reader friendly controls.

## Sticker sheets included

| Choice in the app | Matches | Numbers checked? |
|---|---|---|
| Round 2 1/2", 12 per sheet (the default) | Avery 5294, the sheets she uses | From two label-template sites that agree with each other: labelgrid.org (which says it checked against Avery's template) and allmylabels.com. Top margin 7/16", left margin 1/4", 2 3/4" across from one circle to the next, 2 17/32" down. Not checked against Avery's own file (avery.com could not be reached) or on a real sheet. |
| Rectangle 2" x 4", 10 per sheet | Avery 5163, 8163, 18163, 5263 | Not checked against Avery's own file (avery.com could not be reached from here). Taken from widely published template measurements. |
| Rectangle 3 1/3" x 4", 6 per sheet | Avery 5164, 8164 | Not checked, same reason. |
| Round 2", 12 per sheet | like Avery 22807 | **Estimate** (evenly spaced). Do a test print first. |
| Round 2 1/2", 9 per sheet | like Avery 22808 | **Estimate** (evenly spaced). Do a test print first. |
| Plain or full-page sticker paper, 2" x 4" with cut lines | any 8.5" x 11" paper | Our own layout, so it is exact by definition. |
| My own sticker size | whatever is on the package | You type the numbers from the package. |

How the printing was tested: the app was run in a test browser, made every PDF above, and the PDFs were turned into pictures and measured. Every sticker landed within 0.01 inch of where the layout says, nothing printed outside a sticker, skipped stickers stayed blank, and the test page's 2-inch ruler measured 2 inches. This proves the app places things where the layout numbers say. It does **not** prove the layout numbers match a real sticker sheet, which is why the test page and the arrow buttons are there. It was not tried on a real printer or a real iPhone.

## Label rules this follows (Massachusetts)

From the Massachusetts Department of Public Health guidance **"Retail Food Code Standards for Permitted Residential Kitchens"** (dated 04/01/2019), https://www.mass.gov/guidance/retail-food-code-standards-for-permitted-residential-kitchens. Products must be prepackaged with a label, printed in English, with:

1. The name and address of the business. **(Bakery info screen)**
2. The name of the product. **(Name of the baked good)**
3. The ingredients in descending order of predominance by weight, including the sub-ingredients of anything prepared, for example "soy sauce (wheat, soybeans, salt)". **(Ingredients, heaviest first, with packaged ingredients in parentheses)**
4. The net weight or net volume. **(Amount and unit; prints US and metric)**
5. Allergen information as federal labeling requires. **(Allergens and the "Contains:" line)**
6. Nutrition labeling only if the label makes a nutrient content claim, a health claim, or other nutrition information. **(Not built in. The Help screen explains when one is needed.)**

The same page says only non-time/temperature-control-for-safety foods (baked goods, jams, jellies and the like) may be made. It does **not** require a "made in a residential kitchen" statement on the label.

Federal allergen rules: the FDA's nine major allergens are milk, eggs, fish, crustacean shellfish, tree nuts, peanuts, wheat, soybeans and sesame (sesame since January 1, 2023), and the label must name the type of tree nut, the species of fish and the species of crustacean shellfish, either in the ingredient list or in a "Contains" statement. https://www.fda.gov/food/food-labeling-nutrition/food-allergies. FDA's final allergen guidance (Edition 5, January 2025) no longer treats coconut as a tree nut, so the app does not add coconut to "Contains" by itself but shows a reminder.

Local extras: towns can ask for more. For example, Arlington's residential kitchen permit packet asks for a sell-by date when shelf life is under 90 days and "Keep refrigerated" or "Keep frozen" when a product is perishable. The app has a best-by date (on by default), a storage note, and an "Extra line on every label" for anything a Board of Health asks for, like a permit number.

### Not checked

- Her own town's Board of Health requirements (Canton or wherever her permit is). Ask them to look at a printed sample label; most ask for one with the permit application.
- The federal minimum type size and the exact net-quantity wording rules (21 CFR 101.105). The app prints "Net Wt. 8 oz (227 g)" and, for 1 to 4 pounds, "Net Wt. 24 oz (1 lb 8 oz) 680 g", and warns when text gets smaller than 6 point, but those rules were not reviewed for this build.
- Avery's own template files (see the table above).
- Printing from an iPhone. Apple's print window may add margins; if stickers are off, "Save as PDF" and print that file, or use the arrow buttons.

This app is a helper, not legal advice. It cannot see inside packaged ingredients, so always read those packages.

## Recipe import: what works and what doesn't

- **Works: paste the recipe text.** The recipe reader is a copy of Recado's `src/parse.js` and `src/units.js` (from the CharlieJSmith57/recado repository, commit 78494b0, Dec 20, 2026), placed in `js/recipe/`. It runs in the browser. Her app does not call Recado's app or server, or any other server.
- **Not included: paste a link.** A page on GitHub Pages can't read another website by itself: browsers block it unless that website (or a server in between) allows it. Without a server of our own, a link can't be opened, so this was left out.
- **Not included: "Share to" from Pinterest.** A web app can only appear in the share menu on Android (Chrome, after installing), not on iPhone, and Pinterest shares a link rather than the recipe, which runs into the same problem as above.
- The app keeps the recipe's order and does not guess weights, because cups and spoons can't be turned into weights without knowing each ingredient's density.

## Keep the address the same

The app lives at the top level of the repository, so its address is the repository's main Pages address. Don't move it into a folder, rename the repository, or change `start_url` and `scope` in `manifest.webmanifest`: the home-screen icon on her phone points at this address.

## Putting it on GitHub Pages

1. Upload every file and folder here to the top level of the repository (so `index.html` sits at the top, next to `js/`, `icons/` and the rest). Keep the hidden file `.nojekyll`.
2. In the repository: **Settings > Pages > Build and deployment > Source: Deploy from a branch > Branch: main, folder: / (root) > Save.** Only the repository owner (or an admin) can do this step.
3. After a minute or two the page is at `https://<owner>.github.io/<repository-name>/`.
4. On the phone, open that address in Safari, tap Share, then **Add to Home Screen**.

When you change any file later, also change `VERSION` at the top of `sw.js` (it is `bakery-labels-v4` now) so phones pick up the update.

## Files

- `index.html`, `styles.css`: the page and its look.
- `js/core.js`: allergen check, label wording, sheet layouts and the PDF maker (no browser needed, so it can be tested).
- `js/render.js`: draws one label. The same drawing is used for the preview, printing, the PDF and the picture.
- `js/app.js`: the screens.
- `js/recipe/`: the recipe reader copied from Recado (`parse.js`, `units.js`) and `bridge.js`, which hands it to the app.
- `manifest.webmanifest`, `sw.js`, `icons/`: home-screen icon and offline support.
- `tests/core.test.mjs`: run `node --test tests/core.test.mjs` (14 tests).

No build step and no outside services: plain HTML, CSS and JavaScript.

## Small assumptions made

- Letter paper (8.5" x 11") only.
- Ingredients are typed one per line; packaged ingredients get their own ingredients in parentheses.
- A "Best by" date is printed by default, 7 days after the baking date; each label can switch to "Made on", both, or no date. The baking date is today unless changed on the print screen.
- State is filled in as MA.
- The look is deliberately plain until she has feedback.
