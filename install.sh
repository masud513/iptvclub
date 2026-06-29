#!/bin/bash
# ==========================================================================
# Dhaka Boat Club IPTV Portal - Ubuntu VPS Setup Script
# ==========================================================================

# Exit on error
set -e

echo "======================================================="
echo "  Starting Dhaka Boat Club IPTV Portal Installation"
echo "======================================================="

# 1. Update package lists
echo "--> Updating package lists..."
sudo apt-get update -y

# 2. Install Node.js (v20)
if ! command -v node &> /dev/null; then
    echo "--> Installing Node.js v20..."
    curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
    sudo apt-get install -y nodejs
else
    echo "--> Node.js is already installed ($(node -v))"
fi

# 3. Install PM2 (Process Manager) globally
if ! command -v pm2 &> /dev/null; then
    echo "--> Installing PM2 globally..."
    sudo npm install -g pm2
else
    echo "--> PM2 is already installed ($(pm2 -v))"
fi

# 4. Install project dependencies
echo "--> Installing project dependencies..."
npm install

# 5. Start the IPTV server using PM2
echo "--> Starting IPTV server with PM2..."
pm2 delete dbcl-iptv 2>/dev/null || true
pm2 start server.js --name "dbcl-iptv" --env PORT=3080

# 6. Configure PM2 to start on system boot
echo "--> Configuring PM2 startup service..."
# Generate and execute startup command
STARTUP_CMD=$(pm2 startup systemd | grep "sudo env")
if [ ! -z "$STARTUP_CMD" ]; then
    eval "$STARTUP_CMD"
fi
pm2 save

# 7. Configure UFW Firewall (if enabled)
if command -v ufw &> /dev/null && sudo ufw status | grep -q "Status: active"; then
    echo "--> Opening port 3080 in UFW firewall..."
    sudo ufw allow 3080/tcp
fi

# Get public IP address
PUBLIC_IP=$(curl -s https://api.ipify.org || echo "YOUR_VPS_IP")

echo "======================================================="
echo "  Dhaka Boat Club IPTV Portal Installed Successfully!"
echo "  "
echo "  Access the portal at: http://${PUBLIC_IP}:3080"
echo "  "
echo "  Useful Commands:"
echo "  - View logs:          pm2 logs dbcl-iptv"
echo "  - Restart server:     pm2 restart dbcl-iptv"
echo "  - Stop server:        pm2 stop dbcl-iptv"
echo "======================================================="
