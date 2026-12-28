/**
 * Whether this is an iPhone, in any browser. Its number pad has no minus key, unlike other keyboards.
 */
export function isIPhone(): boolean {
    return /iPhone/.test(navigator.userAgent);
}
