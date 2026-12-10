/** Resume una lista de páginas como rangos legibles: [1,2,3,7] → "1-3, 7". */
export const formatPageRanges = (pages: number[]): string => {
  const ranges: string[] = [];
  let start = pages[0];
  let previous = pages[0];

  for (const page of [...pages.slice(1), Number.NaN]) {
    if (page === previous + 1) {
      previous = page;
      continue;
    }
    ranges.push(start === previous ? `${start}` : `${start}-${previous}`);
    start = page;
    previous = page;
  }

  return ranges.join(', ');
};
