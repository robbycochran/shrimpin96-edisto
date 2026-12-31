// Short observations for the line and the ice chest. Keys match creel.js.
// Species choices, sources and limits of the flavor notes are in docs/creel-notes.md.
export const fishNotes={
  whiting:{
    scientific:'Menticirrhus americanus',
    behavior:'A chin whisker finds buried worms.',flavor:'Mild, firm white meat.'
  },
  flounder:{
    scientific:'Paralichthys lethostigma',
    behavior:'Blends into the mud to ambush prey.',flavor:'Mild with delicate flakes.'
  },
  trout:{
    scientific:'Cynoscion nebulosus',
    behavior:'Males call near pilings at night.',flavor:'Mild with light, moist flakes.'
  },
  red:{
    scientific:'Sciaenops ocellatus',
    behavior:'Males drum at the inlets in fall.',flavor:'Firm with a hint of sweetness.'
  },
  king:{
    scientific:'Scomberomorus cavalla',
    behavior:'Leaps clear of the water after prey.',flavor:'Bold, rich and flaky.'
  },
  mahi:{
    scientific:'Coryphaena hippurus',
    behavior:'Hunts around rafts of sargassum.',flavor:'Sweet with big, juicy flakes.'
  },
  drum:{
    scientific:'Pogonias cromis',
    behavior:'Crushes shells with throat teeth.',flavor:'Sweet with a coarse, firm flake.'
  },
  tarpon:{
    scientific:'Megalops atlanticus',
    behavior:'Rolls at the surface to gulp air.',flavor:'Bony and rarely eaten.'
  },
  cobia:{
    scientific:'Rachycentron canadum',
    behavior:'Follows rays as they stir up prey.',flavor:'Firm and rich with a sweet edge.'
  },
  spot:{
    scientific:'Leiostomus xanthurus',
    behavior:'Sifts tiny prey from gulps of mud.',flavor:'Light, lean and fairly firm.'
  },
  mullet:{
    scientific:'Mugil cephalus',
    behavior:'Young mullet run up tidal creeks.',flavor:'Rich with a nutty taste.'
  },
  pin:{
    scientific:'Lagodon rhomboides',
    behavior:'Young pinfish snap up tiny shrimp.',flavor:'Small, rarely eaten. Often bait.'
  }
};

// The rod calls this on every frame. Only touch the DOM on a change of catch.
export function showFishNotes(panel,kind){
  const notes=fishNotes[kind];
  if(panel.dataset.kind===(notes?kind:''))return;
  panel.dataset.kind=notes?kind:'';
  panel.hidden=!notes;
  panel.replaceChildren();
  if(!notes)return;
  for(const key of ['scientific','behavior','flavor']){
    const line=document.createElement(key==='scientific'?'em':'span');
    line.textContent=notes[key];
    panel.append(line);
  }
}
