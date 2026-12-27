/** Bundled original athlete photos (not the JPEG mockup previews). Big Ramy uses the sharper stage photo. */
export const INSPIRED_PHOTOS: Record<string, number> = {
  "01-dorian-yates.jpg": require("../../assets/inspired/01-dorian-yates.jpg") as number,
  "02-arnold-schwarzenegger-flex.png": require("../../assets/inspired/02-arnold-schwarzenegger-flex.png") as number,
  "03-frank-zane-color.png": require("../../assets/inspired/03-frank-zane-color.png") as number,
  "04-jay-cutler.jpg": require("../../assets/inspired/04-jay-cutler.jpg") as number,
  "05-phil-heath.jpg": require("../../assets/inspired/05-phil-heath.jpg") as number,
  "06-lee-haney.jpg": require("../../assets/inspired/06-lee-haney.jpg") as number,
  "07-mike-mentzer.jpg": require("../../assets/inspired/07-mike-mentzer.jpg") as number,
  "08-chris-bumstead-stage.png": require("../../assets/inspired/08-chris-bumstead-stage.png") as number,
  "09-big-ramy-stage.png": require("../../assets/inspired/09-big-ramy-stage.png") as number,
  "10-mohamed-makkawy.jpg": require("../../assets/inspired/10-mohamed-makkawy.jpg") as number,
  "11-nasser-el-sonbaty.jpg": require("../../assets/inspired/11-nasser-el-sonbaty.jpg") as number,
  "12-sam-sulek.jpg": require("../../assets/inspired/12-sam-sulek.jpg") as number,
  "13-lee-labrada.jpg": require("../../assets/inspired/13-lee-labrada.jpg") as number,
  "14-shaun-clarida.jpg": require("../../assets/inspired/14-shaun-clarida.jpg") as number,
  "15-samson-dauda.jpg": require("../../assets/inspired/15-samson-dauda.jpg") as number,
};

export function inspiredPhoto(file: string): number {
  const src = INSPIRED_PHOTOS[file];
  if (!src) throw new Error(`missing inspired photo ${file}`);
  return src;
}
