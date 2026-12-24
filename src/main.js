'use strict';

const { Plugin, Notice, setIcon, setTooltip } = require('obsidian');
const { mount } = require('./panel');
const { attach } = require('./adapter');
const { validate } = require('./engine');
const { initialSettings, resolve } = require('./config');
const { Preferences, Configure } = require('./settings');

class ParametricBases extends Plugin {
  async onload() {
    this.sessions = new Map();
    this.stopped = false;
    this.register(() => {
      this.stopped = true;
      clearTimeout(this.timer);
      this.releaseAll();
    });
    this.settings = initialSettings();
    try {
      this.settings = validate((await this.loadData()) ?? initialSettings());
    } catch (e) {
      this.warn(e);
    }
    if (this.stopped) return;
    const w = this.app.workspace;
    this.addSettingTab(new Preferences(this.app, this));
    this.addCommand({
      id: 'configure-table',
      name: 'Configure table parameters',
      checkCallback: checking => {
        const view = w.activeLeaf?.view;
        if (view?.getViewType() !== 'bases' || !view.file || view.controller?.view?.type !== 'table') return false;
        if (!checking) new Configure(this, view).open();
        return true;
      }
    });
    const schedule = () => {
      if (this.stopped) return;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.reconcile(), 60);
    };
    w.onLayoutReady(schedule);
    for (const event of ['layout-change', 'active-leaf-change', 'file-open']) {
      this.registerEvent(w.on(event, schedule));
    }
    this.registerEvent(this.app.vault.on('rename', schedule));
  }

  warn(error) {
    console.error('Parametric Bases:', error);
    new Notice('Parametric Bases: '+error.message);
  }

  release(c) {
    const dispose = this.sessions.get(c);
    this.sessions.delete(c);
    try { dispose?.(); } catch (e) { this.warn(e); }
  }
  releaseAll() {
    for (const c of [...this.sessions.keys()]) this.release(c);
  }

  mountPanel(view, host, fields, state, onChange) {
    const panel = mount(host, fields, state, onChange);
    const button = host.ownerDocument.createElement('button');
    button.type = 'button';
    button.className = 'clickable-icon pb-configure';
    button.setAttribute('aria-label', 'Configure table parameters');
    setIcon(button, 'settings-2');
    setTooltip(button, 'Configure table parameters');
    button.onclick = () => new Configure(this, view).open();
    host.querySelector('.pb-panel').append(button);
    return panel;
  }

  reconcile() {
    if (this.stopped) return;
    const relevant = new Set(this.settings.bindings.map(b => b.path));
    const controllers = new Set();
    for (const leaf of this.app.workspace.getLeavesOfType('bases')) {
      const view = leaf.view;
      if (leaf.isDeferred || !relevant.has(view.file?.path)) continue;
      const c = view.controller;
      if (!c) {
        if (!this.missingController) this.warn(Error('This version of Bases has no supported table controller.'));
        this.missingController = true;
        continue;
      }
      controllers.add(c);
      if (this.sessions.has(c)) continue;
      try {
        this.sessions.set(c, attach(c,
          (path,name) => resolve(this.settings,path,name),
          (...args) => this.mountPanel(view, ...args), e=>this.warn(e)));
      } catch (e) {
        this.sessions.set(c,null);
        this.warn(e);
      }
    }
    for (const c of this.sessions.keys()) {
      if (!controllers.has(c)) this.release(c);
    }
  }

  async saveSettings(next) {
    if (this.saving) throw Error('A save is already in progress.');
    this.saving = true;
    try {
      next = validate(structuredClone(next));
      await this.saveData(next);
      this.settings = next;
      this.releaseAll();
      this.reconcile();
    } finally { this.saving = false; }
  }
}

module.exports = ParametricBases;
