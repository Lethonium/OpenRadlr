import js from "@eslint/js";
import globals from "globals";

export default [
  // The bay's engine came as finished code in a style of its own; public/js/bay/ connects it and is linted.
  { ignores: ["public/vendor/**", "public/bay/**"] },
  js.configs.recommended,
  {
    files: ["public/js/**/*.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: globals.browser,
    },
  },
  {
    files: ["public/sw.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "script",
      globals: globals.serviceworker,
    },
  },
  {
    files: [
      "test/**/*.js",
      "screenshot.mjs",
      "screenshotArgs.mjs",
      "preload.mjs",
      "worldShots.mjs",
      "worldShotList.mjs",
      "menuShots.mjs",
      "menuShotList.mjs",
      "menuShotPairs.mjs",
      "vendor.mjs",
      "benchHub.mjs",
      "benchRelay.mjs",
      "filmSend.mjs",
      "filmJoin.mjs",
      "filmJoinPlan.mjs",
      "allocations.mjs",
      "bayPhotoPlan.mjs",
      "bayPhotos.mjs",
      "eslint.config.js",
    ],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: globals.node,
    },
  },
  {
    rules: {
      "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      eqeqeq: "error",
      "prefer-const": "error",
    },
  },
];
