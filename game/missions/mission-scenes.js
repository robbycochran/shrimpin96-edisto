import {saturdayOpenings,saturdayEnding} from './saturday-scenes.js';

// Radio scenes are played locally and use the same caption text as the script.
export const readings={
  'supper-beans':['Trev','I promised a side for the potluck. How many you reckon I can feed off one can?'],
  'supper-pots':['Earl','I set twelve pots for her to practice. She says I can ride home.'],
  'supper-bend':['Miss Dot','Earl says you can’t make it in forty-five. I put a dollar on you.'],
  'supper-buckets':['Miss June','Three buckets went over. One says June. Daddy scratched it in for me.'],
  'supper-jump':['Skiff','Hang on, Earl. Take the lens cap off this time.'],
  'supper-throw':['Trev',"My cousin is in town. You better make this cast count, I bet him 5 we'd cooler out."],
  'supper-bonanza':['Darlene',"Jed told me the shrimp were jumpin and swarmin like crazy round here."],
  'supper-dock':['Miss Dot','Earl won’t come eat. Now I’ve got four gators smelling his supper.'],
  'supper-cooler':['Jo','Raymond, you said you’d fix that hinge last shrimp season.'],
  'supper-poles':['Wade','My girl picked that orange. We had it up to our elbows Sunday.'],
  'beans-all':['Trev','All nine flavors! Shooo weee! We’re eatin’ good on the water!'],
  'beans-some':['Trev','That’s a pretty solid bean haul. Get me the big spoon.'],
  'beans-none':['Trev','I’ll bring ice. Please don’t let Earl bring ice.'],
  'pots-all':['Earl','All twelve! Look at her steering that paper plate.'],
  'pots-some':['Earl','She counted the ones you missed. Here, baby. Your turn.'],
  'bend-home':['Miss Dot','Pay up, Earl. I want the crisp one in the back.'],
  'bend-late':['Miss Dot','Oh, shoot. I never did start this watch. Go again.'],
  'buckets-home':['Miss June','Look at that J. Daddy always made the J a fishhook.'],
  'jump-home':['Skiff','Run it back, Earl! Look how much creek’s under me!'],
  'jump-short':['Skiff','Tape over that, Earl. Start with me in the air.'],
  'jump-miss':['Skiff','You got the ramp, Earl. Pan around. I’m waving.'],
  'throw-pancake':['Trev',"Ooh, perfect pancake!"],
  'throw-taco':['Trev',"Net folded like a taco. You fold shirts, too?"],
  'throw-home':['Trev',"Pay up, Cuz. I ain’t taking five dollars in dimes."],
  'throw-empty':['Trev',"There goes my five. I gotta ride home with this fool."],
  'creek-pancake':['Darlene',"Now that’s a pancake. Pass the syrup."],
  'creek-taco':['Darlene',"Nice taco. Want fire sauce on that?"],
  'creek-home':['Darlene',"Slick, get the big cooler. Don’t you tell that man I was wrong."],
  'creek-empty':['Darlene',"Nothin but net. Dang."],
  'dot-home':['Miss Dot','Earl, that step’ll hold. I don’t want to eat by myself.'],
  'dot-caught':['Miss Dot','Officer, you eat okra? Good. Scoot down, Earl.'],
  'hinge-home':['Jo','Four’s fine, Raymond. I get home at six. Try for six.'],
  'pole-home':['Wade','Go on. I’ll tell her you liked the orange.'],
  'pole-caught':['Wade','Here’s the sandpaper. My girl does the painting.'],
  'dawhoo-road':['Miss Dot','I’d sleep clean from Charleston. That bridge rattled… I was home.'],
  'pinball':['Earl','Far as Mama knew, ice cost eight quarters at the old Pavilion.'],
  'steamboat':['Earl','Four men slipped ashore at Steamboat. Bubberson Brown stayed to do the dishes.'],
  'live-oak-shirt':['Jo','Earl’s got a clean shirt under that seat. Somebody ask him proper.'],
  'creek-plates':['Miss June','How many plates? No, honey. Count the hands still heading shrimp.'],
  'foil':['Miss Dot','Skipper, come sit by me. That’s your name pressed in the foil.']
};

function reading(id){
  return {id,name:readings[id][0]};
}

// Judge the spread at splashdown, before the haul can change the outcome.
export function atSplash(course,pancake){
  if(course.id==='ashepoo-throw')return pancake?reading('throw-pancake'):reading('throw-taco');
  if(course.id==='mosquito-bonanza')return pancake?reading('creek-pancake'):reading('creek-taco');
}

// Key by course, never a translated title or position in the catalogue.
export const openings=new Map([
  ...saturdayOpenings,
  ['edisto-beans',reading('supper-beans')],
  ['sound-pots',reading('supper-pots')],
  ['fenwick-bend',reading('supper-bend')],
  ['inlet-buckets',reading('supper-buckets')],
  ['edisto-jump',reading('supper-jump')],
  ['ashepoo-throw',reading('supper-throw')],
  ['mosquito-bonanza',reading('supper-bonanza')],
  ['ice-run',{id:'gulls',name:'Salty Belle'}],
  ['four-at-the-dock',reading('supper-dock')],
  ['blue-cooler',reading('supper-cooler')],
  ['cut-the-line',reading('supper-poles')]
]);

// The finish flag counts once the driver has as many marks as the course needs.
// A chase blocked at launch, an interruption or a new course is silent.
export function ending(run,completed){
  const {course,result,score}=run;
  if(course.kind==='errand')return saturdayEnding(run,completed);
  const won=result==='finished',perfect=score===course.marks.length;
  switch(course.id){
    case 'edisto-beans':
      if(won)return perfect?reading('beans-all'):reading('beans-some');
      if(result==='short')return reading('beans-none');
      break;
    case 'sound-pots':
      if(won)return perfect?reading('pots-all'):reading('pots-some');
      if(result==='short')return reading('pots-some');
      break;
    case 'fenwick-bend':
      if(won)return reading('bend-home');
      if(result==='timeout')return reading('bend-late');
      break;
    case 'inlet-buckets':
      if(won)return reading('buckets-home');
      break;
    case 'edisto-jump':
      if(won)return reading('jump-home');
      if(result==='short')return reading('jump-short');
      if(result==='missed')return reading('jump-miss');
      break;
    case 'ashepoo-throw':
      if(won)return reading('throw-home');
      if(result==='empty')return reading('throw-empty');
      break;
    case 'ice-run':
      if(won)return {id:'dock',name:'B&B Seafood'};
      if(result==='timeout')return {id:'ice',name:'Fish house'};
      if(result==='empty')return reading('creek-empty');
      break;
    case 'mosquito-bonanza':
      if(won)return reading('creek-home');
      if(result==='empty')return reading('creek-empty');
      break;
    case 'four-at-the-dock':
      if(won)return reading('dot-home');
      if(result==='caught')return reading('dot-caught');
      break;
    case 'blue-cooler':
      if(won)return reading('hinge-home');
      break;
    case 'cut-the-line':
      if(won)return reading('pole-home');
      if(result==='caught')return reading('pole-caught');
  }
}
