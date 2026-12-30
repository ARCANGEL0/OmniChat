# Controls and navigation

## Phone

1. Pair with OmniChat Bridge: tap **Scan QR code** and point the camera at the QR code in the Bridge's window, or tap **Pair with a code** and type the code OmniChat shows into the Bridge. **Try the demo** opens sample chats instead.
2. Choose an account in **Networks**. Duplicate protocols are labelled with their account identity.
3. Use **Show archived / Show active** inside an account.
4. Open a conversation to read and send text. Incoming messages are left; outgoing messages are right.
5. **Archive chat / Unarchive chat** waits for Beeper confirmation. Failed changes leave the chat in its original workspace.
6. Open speech settings to choose a provider, endpoint, key, model, and optional language.

## Glasses

- **Change app** returns to the account list.
- The network menu is a horizontal carousel using official Simple Icons brand paths: the selected network has a large logo and name, with smaller neighboring logos. Swipe to move the selection and tap to open it. The header shows the OmniChat mark and live HH:MM time.
- Chat lists show the selected app's logo and title with live HH:MM time. The cursor is a fixed text overlay, so selection changes are text-only upgrades and never resend profile/Unicode panels. Image loads and transfers time out after 8 seconds without blocking navigation.
- Paired through OmniChat Bridge, the open conversation and chat list reload as soon as Beeper reports a change (its live events), even with the phone locked. A slow check every 30 seconds (conversation) or 60 seconds (chat list) covers an event that never came. Without live events (a direct connection, the demo, or a Beeper Desktop without its live socket), the conversation refreshes every 3 seconds and the chat list every 15 seconds while visible. Requests never overlap.
- Reactions appear as emoji badges on the original message rather than separate reaction-update bubbles. Select a reacted message to see its badge; focused messages include the same reactions.
- Messages with attachments show a paperclip inside the selected bubble without holding. Image action cards offer View image, Reply, and Cancel.
- Swipe up past the oldest loaded message to fetch the previous cursor page. A loading indicator appears while older history is prepended, and the current selection is preserved. There is no fixed history cap.
- Chat-list menu contains **Change app** and **Show archived** or **Show active**.
- Conversation menu contains **Change app** and **Archive** or **Unarchive**.
- Conversation tap starts recording; another tap stops. Messages stay visible while the footer microphone is highlighted and live level bars animate.
- Swipe in a conversation to select the adjacent message. The selected bubble is highlighted and remains visible.
- R1 **long-press** opens a message action card: **Reply/Cancel** for text, or **View image/Reply/Cancel** for an image. Swipe to choose and tap to confirm. Focus changes never discard a recording.
- While viewing an image, swipe up to zoom in and down to zoom out. Double-tap returns to the action card.
- In a focused message, swipe to move between messages or through parts of a long message. The menu contains **Reply**, **Close**, and **Change app**.
- **Reply** quotes the exact focused message for phone text, transcribed text, or an audio reply. A quote is cleared only after a successful send or explicit cancellation.
- After stopping choose **Send audio**, **Transcribe**, or **Cancel**. Nothing sends on stop alone.
- Transcription review visibly offers **Send as text**, **Send as voice note**, **Listen again**, and **Cancel**. Swipe to move the action cursor, tap to confirm, and long-press to move through a long transcript. Native menu shortcuts remain available.
- Chat lists use two cached visual panels for profile photos (or initials) and original Unicode titles. Real Beeper `mxc://`, `localmxc://`, file, and HTTP assets are fetched through the configured server's authenticated asset route.
- Japanese and other unsupported scripts are rendered from bundled/local fonts into cached 4-bit images. Ordinary Latin text and cursor movement stay native; photos use authenticated, sequential image transfers.
- Inner double-tap goes back or cancels the current voice flow. Root double-tap invokes the system exit confirmation.

If microphone close fails but audio exists, the same send/transcribe/cancel choices remain available. Provider or upload errors preserve the recording for fallback to audio or another attempt.
