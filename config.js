// BattleCoach logs site — the ONE place the receiver address lives.
// index.html, charts.html and signup.html load this file and read RECEIVER_URL.
//
// TODO(John): replace the placeholder below with the BattleCoach
// receiver's Apps Script web-app URL (it ends in /exec), then commit
// this one-line change. Until you do, the board shows labelled sample
// data and charts.html can still render a dropped fight.json by hand.
//
// The receiver URL is a public endpoint, not a secret — but never put
// an upload key or the admin DELETE_KEY in this file or anywhere else
// in this repo. Keys live only in each player's local
// data/upload_config.json and in the receiver's Script Properties.
const RECEIVER_URL = 'https://script.google.com/macros/s/RECEIVER-NOT-SET/exec';
