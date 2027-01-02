# Share to the inbox

Approved by the owner on 2027-01-02.

**Why:** links, reels and photos (also those of the glasses, which land in the iPhone photo library) get lost on the way. Hands-free capture already exists through Avenkin and stays unchanged.

**Approaches:** (1) iPhone shortcut plus a receiver in LifeOS, chosen: free, reuses inbox, signed links and file storage. (2) Links and text only: smaller, but no glasses photos. (3) Native iPhone app: far too much work.

**Design**
- New signed action `share` next to the tag links. The link can only add to the inbox.
- JSON `{"text": "..."}` for links and text, or the photo itself as request body (JPEG, PNG, WebP by content, up to 6 MB).
- The same open text or photo is kept once. Photos get an id derived from their content, so a repeat never stores a second file.
- Entries have no area, so they are private. No model is called.
- Two small shortcuts use the same link, one for links and text, one for photos. This avoids a branch in the shortcut, and iOS offers only the fitting one.

**Not included:** video files, reel download, offline queue, revoking a single link.
