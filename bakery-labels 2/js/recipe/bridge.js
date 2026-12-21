// Loads the recipe reader (copied from Recado's src/parse.js and src/units.js) and hands it to the app.
// It runs only on this device: nothing is sent to any server.
import { parseRecipe } from "./parse.js";
window.RecipeParse = { parseRecipe };
window.dispatchEvent(new Event("recipeparse-ready"));
