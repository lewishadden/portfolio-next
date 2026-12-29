/** Wide layouts push the station's hero object to the right of the copy. No three.js: the DOM asks too */
export const isWideViewport = (width: number, height: number) =>
  width >= 900 && width / height > 1.1;
