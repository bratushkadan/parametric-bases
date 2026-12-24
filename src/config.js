'use strict';

function initialSettings() {
  return {
    profiles: {
      Tasks: [
        { id:'category', label:'Category', type:'select', property:'note.task/category' },
        { id:'status', label:'Status', type:'select', property:'note.status' },
        { id:'priority', label:'Min priority', type:'min', property:'note.task/priority',
          min:-1, max:10, step:1, default:0 },
        { id:'hide', label:'Hide completed', type:'hideCompleted', property:'note.status',
          doneValue:'done', dateProperty:'note.completed' }
      ]
    },
    bindings: []
  };
}

function resolve(settings, path, view) {
  const match = settings.bindings.find(b => b.path === path && b.view === view);
  return match && settings.profiles[match.profile];
}
module.exports = { initialSettings, resolve };
