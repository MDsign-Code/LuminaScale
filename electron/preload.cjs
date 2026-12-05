'use strict';

const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('luminaDesktop', {
  isElectron: true,
  platform: process.platform,
});
