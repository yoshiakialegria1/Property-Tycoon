# Property-Tycoon
is an exciting property-trading board game inspired by classic real-estate games. Buy properties, collect rent, build houses and hotels, trade with opponents, and grow your empire as you compete to become the wealthiest player.

## Playing online

Open the game, press **Start**, then **Host an online game**. Share the invite link (or the 5-character room code) with your friends; each of them joins on their own phone or computer, picks a piece, and the host starts the game.

- The host's browser runs the game, so the host must keep the page open. If a guest drops out, the CPU plays their seat until they rejoin with the same link.
- Devices connect to each other directly (WebRTC) using [PeerJS](https://peerjs.com) and its free public matchmaking server, so the game still needs no server of its own. The page has to be served over `https://` (GitHub Pages works) or from `localhost`.
- To use your own [PeerServer](https://github.com/peers/peerjs-server) instead, add `?peer=host:port` to the address on every device.
