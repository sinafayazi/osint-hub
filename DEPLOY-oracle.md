# Deploy on Oracle Cloud (free forever)

The site, the worker and HTTPS run on one free Oracle VM with Docker. Total cost: 0.

## 1. Sign up

1. Go to <https://signup.cloud.oracle.com> and create a **Free Tier** account.
2. **Home region**: pick one close to your visitors with free ARM capacity, e.g. *Germany Central (Frankfurt)*, *Netherlands Northwest (Amsterdam)* or *UAE East (Dubai)*. You can't change it later.
3. **Card**: Oracle asks for a card only to verify you; Always Free resources are never charged. Many **debit** Visa/Mastercard cards work if they allow international online payments. Prepaid, virtual and Iranian-issued cards are usually refused, and Oracle doesn't accept sign-ups from sanctioned countries (the address must be outside them).

## 2. Create the VM

Menu → **Compute → Instances → Create instance**

| Setting | Value |
|---|---|
| Image | **Canonical Ubuntu 24.04** (the aarch64 one is picked automatically) |
| Shape | **Ampere → VM.Standard.A1.Flex**, **4 OCPU, 24 GB memory** (the whole free allowance) |
| Boot volume | 100 GB (free up to 200 GB) |
| SSH keys | upload your public key (`cat ~/.ssh/id_ed25519.pub`) |

If you get *"Out of capacity"*, try again later or with another availability domain; free ARM capacity comes and goes.

Note the **public IP** when it's running.

## 3. Open ports 80 and 443

Two firewalls must allow web traffic.

**Oracle's network:** instance page → *Subnet* → *Default Security List* → **Add Ingress Rules**: source `0.0.0.0/0`, TCP, destination ports `80,443`.

**The VM's own firewall** (Oracle's Ubuntu image blocks everything but SSH):

```bash
ssh ubuntu@YOUR_IP
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save
```

## 4. Install Docker

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker ubuntu && exit   # log out and back in so the group applies
```

## 5. Copy the project to the VM

From your Mac (no GitHub needed; the database, keys and local downloads stay behind):

```bash
rsync -az --exclude node_modules --exclude .next --exclude 'db/*' --exclude .env \
  ~/dev/osint-hub/ ubuntu@YOUR_IP:~/osint-hub/
scp ~/dev/osint-hub/.env ubuntu@YOUR_IP:~/osint-hub/.env
```

(Or `git clone` your repo there if you put it on GitHub.)

## 6. Set the address and start

Free HTTPS without buying a domain: **sslip.io** turns your IP into a hostname. For IP `140.238.12.34` the address is `140-238-12-34.sslip.io`.

```bash
ssh ubuntu@YOUR_IP
cd ~/osint-hub
echo "SITE_ADDRESS=140-238-12-34.sslip.io" >> .env   # your IP with dashes, or your own domain
docker compose up -d --build                           # first build takes ~10 minutes
```

Open `https://140-238-12-34.sslip.io`. Caddy gets the certificate by itself on the first visit.

The database starts empty and fills itself: aircraft within minutes, world events, satellites and sanctions within the first hour.

**Privacy note:** an sslip.io address contains the server's IP, and the site maps unrest in Iran. For a public launch, use your own domain behind Cloudflare (free plan; set `SITE_ADDRESS` to the domain and point Cloudflare at the VM) so the origin IP stays hidden, and keep analytics and IP logging off. See *Operator safety* in the README.

## Optional: bring your existing data

To keep today's database (events, history) instead of starting fresh:

```bash
# on the Mac: a consistent copy, even while the worker is running
sqlite3 ~/dev/osint-hub/db/osint.sqlite ".backup /tmp/osint.sqlite"
scp /tmp/osint.sqlite ubuntu@YOUR_IP:~/
# on the VM: load it into the database volume
cd ~/osint-hub && docker compose stop web worker
docker run --rm -v osint-hub_db:/data -v ~/:/in alpine sh -c "cp /in/osint.sqlite /data/osint.sqlite && chown 1000:1000 /data/osint.sqlite"
docker compose start web worker
```

## Day to day

| What | Command (in `~/osint-hub` on the VM) |
|---|---|
| See what the worker is doing | `docker compose logs -f worker` |
| Update after changes | rsync again from the Mac, then `docker compose up -d --build` |
| Restart | `docker compose restart` |
| Back up the database | `docker compose exec web node -e "require('better-sqlite3')('/data/osint.sqlite').backup('/data/backup.sqlite')"` then `docker compose cp web:/data/backup.sqlite .` |

Keys go in `.env` (see `.env.example`): `OPENSKY_CLIENT_ID/SECRET` for worldwide aircraft every ~90 s, `FIRMS_MAP_KEY` for fires, `AISSTREAM_API_KEY` for ships, `ANTHROPIC_API_KEY` for reading Telegram posts. After editing `.env`: `docker compose up -d`.
