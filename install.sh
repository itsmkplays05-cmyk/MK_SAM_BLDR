#!/usr/bin/env bash
# Its Bot Panel - ONE-command installer / updater for Ubuntu 24.04 | Made by Mayank Keer
#   From GitHub:   curl -fsSL https://raw.githubusercontent.com/itsmkplays05-cmyk/ITS_AFK_BOT_FILES/main/install.sh | sudo bash
#   Options (env): PORT=3000  REPO=user/repo  BRANCH=main
set -e
REPO="${REPO:-itsmkplays05-cmyk/ITS_AFK_BOT_FILES}"; BRANCH="${BRANCH:-main}"
APP=/opt/itsbotpanel; DATA=/var/lib/itsbotpanel; PORT="${PORT:-3000}"; NODEV=v22.11.0
[ "$(id -u)" -eq 0 ] || { echo "Run as root:  sudo bash install.sh"; exit 1; }
G='\033[1;32m'; N='\033[0m'; say(){ echo -e "${G}==>${N} $*"; }
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a NEEDRESTART_SUSPEND=1

say "[1/5] Preparing system (no prompts, no lock waiting)"
systemctl stop unattended-upgrades apt-daily.service apt-daily-upgrade.service 2>/dev/null || true
for i in $(seq 1 60); do fuser /var/lib/dpkg/lock-frontend >/dev/null 2>&1 || break; sleep 2; done
dpkg --configure -a >/dev/null 2>&1 || true
cat >/etc/apt/apt.conf.d/99itsbot <<'CONF'
Acquire::ForceIPv4 "true";
Acquire::Retries "3";
Acquire::http::Timeout "20";
APT::Install-Recommends "false";
APT::Install-Suggests "false";
DPkg::Lock::Timeout "300";
Dpkg::Options { "--force-confdef"; "--force-confold"; };
CONF
apt-get update -qq && apt-get install -y -qq curl ca-certificates tar xz-utils procps >/dev/null

say "[2/5] Installing Node.js (fast official binary)"
if ! node -v 2>/dev/null | grep -qE '^v(2[2-9]|[3-9][0-9])'; then
  case "$(uname -m)" in x86_64) A=x64;; aarch64|arm64) A=arm64;; *) A=x64;; esac
  if curl -fsSL --retry 3 --connect-timeout 20 "https://nodejs.org/dist/$NODEV/node-$NODEV-linux-$A.tar.xz" | tar -xJ -C /usr/local --strip-components=1 --no-same-owner; then :; else
    echo "Node binary download failed, falling back to apt"; apt-get install -y -qq nodejs npm >/dev/null; fi
fi
node -v >/dev/null || { echo "Node install failed"; exit 1; }

say "[3/5] Fetching panel files from GitHub ($REPO)"
mkdir -p "$APP" "$DATA"
SRC=""; [ -f "${BASH_SOURCE[0]:-}" ] && SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [ -n "$SRC" ] && [ "$SRC" != "$APP" ] && [ -f "$SRC/server.js" ] && [ -f "$SRC/index.html" ] && [ -z "$FORCE_GITHUB" ]; then
  cp -f "$SRC"/server.js "$SRC"/logger.js "$SRC"/index.html "$SRC"/package.json "$SRC"/builder.js "$SRC"/panel.html "$APP"/; cp -f "$SRC"/config.json "$SRC"/logo.* "$APP"/ 2>/dev/null || true
else
  T=$(mktemp -d); curl -fsSL --retry 3 "https://github.com/$REPO/archive/refs/heads/$BRANCH.tar.gz" | tar -xz -C "$T" --strip-components=1
  cp -f "$T"/server.js "$T"/logger.js "$T"/index.html "$T"/package.json "$T"/builder.js "$T"/panel.html "$APP"/; cp -f "$T"/config.json "$T"/logo.* "$APP"/ 2>/dev/null || true; rm -rf "$T"
fi
printf 'REPO=%s\nBRANCH=%s\n' "$REPO" "$BRANCH" > "$DATA/install.env"

say "[4/5] Installing bot library (mineflayer)"
cd "$APP"
npm install --omit=dev --no-audit --no-fund --no-progress --fetch-retries=5 --fetch-timeout=60000 --loglevel=error
node -e "require('mineflayer')" || { echo "mineflayer failed to install"; exit 1; }

say "[5/5] Starting service"
echo "$PORT" > "$DATA/port"
SYSD=0; [ -d /run/systemd/system ] && command -v systemctl >/dev/null 2>&1 && SYSD=1
echo "$SYSD" > "$DATA/systemd"

# runner used when the VPS has no systemd (containers): auto-restarts the panel
cat >/usr/local/bin/itspanel-run <<'RUN'
#!/usr/bin/env bash
export DATA_DIR=/var/lib/itsbotpanel PORT=$(cat /var/lib/itsbotpanel/port 2>/dev/null || echo 3000)
L=/var/log/itsbotpanel.log; cd /opt/itsbotpanel
while true; do
  [ "$(stat -c%s $L 2>/dev/null || echo 0)" -gt 5000000 ] && : > $L
  node server.js >> $L 2>&1; sleep 3
done
RUN
chmod +x /usr/local/bin/itspanel-run

cat >/usr/local/bin/itspanel <<'CLI'
#!/usr/bin/env bash
D=/var/lib/itsbotpanel; A=/opt/itsbotpanel; U=/etc/systemd/system/itsbotpanel.service; L=/var/log/itsbotpanel.log
. $D/install.env 2>/dev/null; SY=$(cat $D/systemd 2>/dev/null || echo 0); P=$(cat $D/port 2>/dev/null || echo 3000)
run(){ pgrep -f itspanel-run >/dev/null || { nohup setsid /usr/local/bin/itspanel-run >/dev/null 2>&1 & sleep 2; }; }
halt(){ pkill -f itspanel-run 2>/dev/null; pkill -f "$A/server.js" 2>/dev/null; pkill -f "node .*server.js" 2>/dev/null; sleep 1; }
go(){ if [ "$SY" = 1 ]; then systemctl "$1" itsbotpanel; else case "$1" in start) run;; stop) halt;; restart) halt; run;; esac; fi; echo "$1 ok"; }
case "$1" in
 start|stop|restart) go $1;;
 status) if [ "$SY" = 1 ]; then systemctl status itsbotpanel --no-pager | head -12; else pgrep -f "server.js" >/dev/null && echo RUNNING || echo STOPPED; tail -n 5 $L; fi;;
 logs) if [ "$SY" = 1 ]; then journalctl -u itsbotpanel -f -n 60; else tail -n 60 -f $L; fi;;
 url) echo "http://$(curl -4 -s --max-time 4 ifconfig.me || hostname -I | cut -d' ' -f1):$P";;
 config) echo "$A/config.json"; echo "edit with: nano $A/config.json  then: itspanel restart";;
 port) [ -n "$2" ] || { echo "usage: itspanel port 3000"; exit 1; }; echo "$2" > $D/port; [ "$SY" = 1 ] && sed -i "s/^Environment=PORT=.*/Environment=PORT=$2/" $U && systemctl daemon-reload; go restart; ufw allow "$2"/tcp >/dev/null 2>&1; echo "port $2";;
 update) curl -fsSL "https://raw.githubusercontent.com/$REPO/$BRANCH/install.sh" | REPO=$REPO BRANCH=$BRANCH PORT=$P FORCE_GITHUB=1 bash;;
 reinstall) halt; rm -rf $A/node_modules; curl -fsSL "https://raw.githubusercontent.com/$REPO/$BRANCH/install.sh" | REPO=$REPO BRANCH=$BRANCH PORT=$P FORCE_GITHUB=1 bash;;
 uninstall) read -p "Delete panel AND all bot data? (yes/no) " x; [ "$x" = yes ] && { halt; [ "$SY" = 1 ] && systemctl disable --now itsbotpanel; rm -rf $A $D $U /usr/local/bin/itspanel /usr/local/bin/itspanel-run; echo removed; };;
 *) echo "Its Bot Panel - itspanel {start|stop|restart|status|logs|url|config|port N|update|reinstall|uninstall}";;
esac
CLI
chmod +x /usr/local/bin/itspanel

if [ "$SYSD" = 1 ]; then
cat >/etc/systemd/system/itsbotpanel.service <<UNIT
[Unit]
Description=Its Bot Panel
After=network-online.target
Wants=network-online.target
[Service]
WorkingDirectory=$APP
Environment=DATA_DIR=$DATA
Environment=PORT=$PORT
ExecStart=/usr/local/bin/node $APP/server.js
Restart=always
RestartSec=3
[Install]
WantedBy=multi-user.target
UNIT
  systemctl daemon-reload; systemctl enable itsbotpanel >/dev/null 2>&1; systemctl restart itsbotpanel
else
  say "No systemd on this VPS (container) - using built-in auto-restart runner"
  itspanel restart
  grep -q itspanel-autostart /root/.bashrc 2>/dev/null || echo 'pgrep -f itspanel-run >/dev/null || itspanel start >/dev/null 2>&1 # itspanel-autostart' >> /root/.bashrc
fi
command -v ufw >/dev/null && ufw status 2>/dev/null | grep -q "Status: active" && ufw allow "$PORT"/tcp >/dev/null 2>&1 || true
sleep 2; pgrep -f "server.js" >/dev/null || { echo "Panel failed to start. Log:"; tail -n 20 /var/log/itsbotpanel.log 2>/dev/null || journalctl -u itsbotpanel -n 20 --no-pager; exit 1; }
IP=$(curl -4 -s --max-time 4 ifconfig.me || hostname -I | cut -d' ' -f1)
echo; say "Its Bot Panel is running!"
echo "   URL:       http://$IP:$PORT   (inside VPS: http://localhost:$PORT)"
echo "   Config:    nano $APP/config.json  (server, usernames, Discord) then: itspanel restart"
echo "   Manage:    itspanel help"
echo "   NOTE: open port $PORT in your VPS provider firewall / port-forward settings."
