// The space between a y-axis label's right end and the axis
export const Y_LABEL_GAP = 12;
// A generous estimate of a character's width in the chart font, as a share of the font size
const CHAR_WIDTH = 0.62;

/**
 * The left padding a chart needs so its y-axis labels fit inside the SVG, which clips them:
 * at least min, more for long labels such as "1000" or "-1000"
 */
export function yAxisPadding(labels: string[], fontSize: number, min: number): number {
    const longest = Math.max(0, ...labels.map(label => label.length));
    return Math.max(min, Math.ceil(longest * fontSize * CHAR_WIDTH) + Y_LABEL_GAP + 4);
}
