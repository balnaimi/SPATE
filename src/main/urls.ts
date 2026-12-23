// Kept as the main-process import path; the implementation is shared with the
// renderer so clipboard monitoring and manual paste use identical rules.
export { URL_RE, detectUrl, extractUrls } from '../shared/urls'
