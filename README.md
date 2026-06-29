# Dhaka Boat Club IPTV Portal - VPS Deployment Guide

This guide explains how to deploy the IPTV Portal on an **Ubuntu VPS**.

---

## 🚀 Quick Installation

### 1. Upload and Extract
Upload the `dbcl-iptv.zip` file to your Ubuntu VPS (e.g., using SFTP, FileZilla, or SCP) and extract it:

```bash
# Install unzip if you don't have it
sudo apt update && sudo apt install -y unzip

# Extract the archive
unzip dbcl-iptv.zip -d dbcl-iptv
cd dbcl-iptv
```

### 2. Run the Installation Script
Make the installer executable and run it:

```bash
chmod +x install.sh
./install.sh
```

The script will automatically:
- Install **Node.js v20** and **PM2**.
- Install all project dependencies (`express`, `cors`, `axios`).
- Start the server on port **3080**.
- Configure it to start automatically if the VPS restarts.
- Allow port `3080` through the UFW firewall.

---

## 🛠️ Managing the Portal

Use **PM2** to manage the server process:

* **View live logs**:
  ```bash
  pm2 logs dbcl-iptv
  ```
* **Restart the server**:
  ```bash
  pm2 restart dbcl-iptv
  ```
* **Stop the server**:
  ```bash
  pm2 stop dbcl-iptv
  ```
* **Check status**:
  ```bash
  pm2 status
  ```

---

## 🔒 Security & Domain (Optional)

If you want to access the portal using a domain name (e.g., `tv.dhakaboatclub.com`) with **SSL (HTTPS)**:

1. **Install Nginx**:
   ```bash
   sudo apt install -y nginx
   ```
2. **Configure Nginx Reverse Proxy**:
   Create a configuration file:
   ```bash
   sudo nano /etc/nginx/sites-available/iptv
   ```
   Add the following content (replace `yourdomain.com` with your actual domain):
   ```nginx
   server {
       listen 80;
       server_name yourdomain.com;

       location / {
           proxy_pass http://127.0.0.1:3080;
           proxy_http_version 1.1;
           proxy_set_header Upgrade $http_upgrade;
           proxy_set_header Connection 'upgrade';
           proxy_set_header Host $host;
           proxy_cache_bypass $http_upgrade;
       }
   }
   ```
3. **Enable the site & restart Nginx**:
   ```bash
   sudo ln -s /etc/nginx/sites-available/iptv /etc/nginx/sites-enabled/
   sudo systemctl restart nginx
   ```
4. **Install SSL via Let's Encrypt**:
   ```bash
   sudo apt install -y certbot python3-certbot-nginx
   sudo certbot --nginx -d yourdomain.com
   ```
