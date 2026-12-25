/** 各工具一次動作的時間（秒）與範圍（公尺）。 */
export const CYCLE = {
  hands: { reach: 0.13, push: 0.2, lift: 0.17, toss: 0.13, back: 0.12, stroke: 0.36, range: 1.45 },
  shovel: { reach: 0.17, push: 0.3, lift: 0.24, toss: 0.17, back: 0.17, stroke: 0.78, range: 1.95 },
  pick: { reach: 0.3, push: 0.11, lift: 0.08, toss: 0.01, back: 0.28, stroke: 0.1, range: 2 },
  blower: { reach: 0.1, push: 0.1, lift: 0.1, toss: 0.1, back: 0.1, stroke: 0.6, range: 1.2 },
};
