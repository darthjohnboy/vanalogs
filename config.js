// BattleCoach logs site — the ONE place the receiver address lives.
// index.html, charts.html and signup.html load this file and read RECEIVER_URL.
//
// Standalone BattleCoach receiver (decoupled from XIchecklist).
//
// The receiver URL is a public endpoint, not a secret — but never put
// an upload key or the admin DELETE_KEY in this file or anywhere else
// in this repo. Keys live only in each player's local
// data/upload_config.json and in the receiver's Script Properties.
const RECEIVER_URL = 'https://script.google.com/macros/s/AKfycbwURpRe-Z0CDu-GK4BiSXkbh4iD_dD4B1k9fClA5gBjMFH3dNk7nDZQfip8992mz34F/exec';
