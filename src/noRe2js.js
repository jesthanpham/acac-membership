/** Stands in for the re2js package in the built app. metro.config.js says why. */
export const RE2JS = {
  compile() {
    throw new Error('Firestore regex filters are left out of this build (see metro.config.js)');
  },
};
