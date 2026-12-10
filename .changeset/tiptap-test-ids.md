---
'@dovetail-ts/tiptap': patch
'@dovetail-ts/test-support': patch
---

The Tiptap extension gives test ids to the remote carets, the remote selections and the comment marks (`data-test-dovetail-caret`, `data-test-dovetail-caret-label`, `data-test-dovetail-selection` and `data-test-dovetail-comment`). The new `TiptapEditorHarness` of `@dovetail-ts/test-support` reads them.
