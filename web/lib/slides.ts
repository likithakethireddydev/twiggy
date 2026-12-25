export interface Slide { slug: string; name: string; hindi: string; line: string; ask: string; colour: string; steam: number }
/** Each slide is something you might say, and the dish it leads to. */
export const SLIDES: Slide[] = [
  { slug: "hyderabadi-chicken-biryani", name: "Hyderabadi Biryani", hindi: "हैदराबादी बिरयानी", line: "Layered, sealed and slow. The leg piece is not negotiable.", ask: "hyderabadi chicken biryani", colour: "#40200f", steam: 1 },
  { slug: "masala-dosa", name: "Masala Dosa", hindi: "मसाला डोसा", line: "Crisp at the edge, soft where the potato is. Eat it fast.", ask: "masala dosa", colour: "#1c2b17", steam: .35 },
  { slug: "paneer-butter-masala", name: "Paneer Butter Masala", hindi: "पनीर बटर मसाला", line: "Tomato, butter, and paneer that gives when you press it.", ask: "paneer butter masala", colour: "#3a170d", steam: .8 },
  { slug: "rogan-josh", name: "Rogan Josh", hindi: "रोगन जोश", line: "For the night you want something with weight to it.", ask: "rogan josh", colour: "#261512", steam: 1 },
  { slug: "pav-bhaji", name: "Pav Bhaji", hindi: "पाव भाजी", line: "Butter first, questions later.", ask: "pav bhaji", colour: "#421b0b", steam: .7 },
  { slug: "gulab-jamun", name: "Gulab Jamun", hindi: "गुलाब जामुन", line: "Warm, soaked through, and gone in two bites.", ask: "gulab jamun", colour: "#3b2208", steam: .4 },
];
