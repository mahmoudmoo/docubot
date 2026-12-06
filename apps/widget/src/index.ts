import { boot } from './boot';
import { findOwnScript } from './loader';

// Entry of the IIFE bundle. `findOwnScript` must run synchronously here, while
// `document.currentScript` still points at our <script> tag. Exports nothing: the only global
// is `window.DocuBot`, defined by `boot`.
void boot(findOwnScript(document));
