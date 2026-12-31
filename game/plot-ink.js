// The two plot renderers and miniature chart share one palette.
export const land=
  [[255,228,120],[255,228,120],[241,194,91],[170,206,126],[240,169,104],[255,242,171]];
export const water=
  [[25,150,157],[16,68,107],[20,41,82],[14,23,55],[9,11,32]];
const terrain=[land[3],land[4],land[5],land[2],land[0],water[0],water[1],water[2],water[4]]
  .map(rgb=>rgb.map(c=>c/255));
// Fine texture, shoals, dry and wet sand, outside the chart, grid.
const accents=
  [[.008,.013,.017],[.052,.136,.122],[.976,.923,.607],[1,.964,.68],[.043,.04,.075],[.066,.092,.115]];
export const inks=[...terrain,...accents];
