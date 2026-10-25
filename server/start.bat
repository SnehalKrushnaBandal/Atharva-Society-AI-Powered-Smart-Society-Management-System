@echo off
REM Sets Avast Root CA so Node.js can reach api.razorpay.com over TLS.
REM Use this script to start the server: .\start.bat
SET NODE_EXTRA_CA_CERTS=%~dp0config\ca-bundle.crt
node server.js
