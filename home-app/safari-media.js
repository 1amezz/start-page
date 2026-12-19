// Finds what is playing in Safari by asking each tab's page (needs Safari > Develop > Developer Settings > "Allow JavaScript from Apple Events").
const { execFile } = require('child_process');
const PROBE = "(function(){var m=[].slice.call(document.querySelectorAll('video,audio')).filter(function(x){return !x.paused&&!x.ended&&x.readyState>2})[0];if(!m)return '';var md=navigator.mediaSession&&navigator.mediaSession.metadata,a='';try{if(md&&md.artwork&&md.artwork.length)a=md.artwork[md.artwork.length-1].src}catch(e){}return JSON.stringify({t:(md&&md.title)||document.title.replace(' - YouTube',''),a:(md&&md.artist)||location.hostname.replace('www.',''),i:a,p:m.currentTime||0,d:isFinite(m.duration)?m.duration:0})})()";
const SCRIPT = `if application "Safari" is running then
tell application "Safari"
set wi to 0
repeat with w in windows
set wi to wi + 1
set ti to 0
repeat with t in tabs of w
set ti to ti + 1
if ti > 25 then exit repeat
try
set r to do JavaScript "${PROBE.replace(/"/g, '\\"')}" in t
if r is not missing value and r is not "" then return (wi as string) & "|" & (ti as string) & "|" & r
on error e
if e contains "Apple Events" then return "BLOCKED"
end try
end repeat
end repeat
end tell
end if
return ""`;
let busy = false;
function poll(cb) {
  if (busy) return; busy = true;
  execFile('osascript', ['-e', SCRIPT], { timeout: 6000 }, (err, out) => {
    busy = false;
    out = (out || '').trim();
    if (err || !out) return cb(null);
    if (out === 'BLOCKED') return cb('blocked');
    const i = out.indexOf('|'), j = out.indexOf('|', i + 1);
    try {
      const o = JSON.parse(out.slice(j + 1));
      cb({ app: 'Safari', state: 'playing', title: o.t || 'Safari', artist: o.a || 'Safari', art: o.i || '', pos: o.p || 0, dur: o.d || 0, w: +out.slice(0, i), tab: +out.slice(i + 1, j) });
    } catch (e) { cb(null); }
  });
}
const CMDS = {
  playpause: "var v=[].slice.call(document.querySelectorAll('video,audio'));var m=v.filter(function(x){return !x.paused})[0]||v[0];if(m){m.paused?m.play():m.pause()}",
  prev: "var b=document.querySelector('.ytp-prev-button');if(b&&b.offsetParent&&!b.disabled){b.click()}else{var m=document.querySelector('video,audio');if(m)m.currentTime=0}",
  next: "var b=document.querySelector('.ytp-next-button');if(b&&b.offsetParent){b.click()}else{var m=document.querySelector('video,audio');if(m&&isFinite(m.duration))m.currentTime=m.duration-0.1}"
};
function control(cmd, media, done) {
  let js = CMDS[cmd];
  if (/^seek:[\d.]+$/.test(cmd)) js = "var v=[].slice.call(document.querySelectorAll('video,audio'));var m=v.filter(function(x){return !x.paused})[0]||v[0];if(m)m.currentTime=" + parseFloat(cmd.slice(5)); if (!js || !media || !media.w) return;
  execFile('osascript', ['-e', `tell application "Safari" to do JavaScript "${js.replace(/"/g, '\\"')}" in tab ${media.tab} of window ${media.w}`], { timeout: 5000 }, () => done && done());
}
module.exports = { poll, control };
