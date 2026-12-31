// A Saturday on the water. Each story can be played first. A win on
// this outing changes an answer, never which jobs can be taken.
export const saturday={
  'offer-ticket':["Basin Radio","Local Catch, up the North Edisto. Anybody got a dry copy of that ticket?"],
  'ticket-start':["Jo","I wrote “local” on that board myself. Now I want to see the ticket."],
  'ticket-turn':["Jo","Boat seventeen. One, seven. Check the number on the box."],
  'ticket-win':["Jo","That’s Ruthie’s boat! Hand me the chalk. Her name’s going up there."],
  'ticket-miss':["Jo","Seventy-one. Well, I know where the grits came from. Wipe off the rest."],
  'ticket-after':["Jo","Ruthie in the paper, Ruthie on the ticket. Y’all hungry?"],
  'offer-wedding':["Basin Radio","One for Luck! Wedding party out in the sound. Mind the bride’s hat."],
  'wedding-start':["Miss Dot","They got married on that little boat. Give ’em one turn for luck."],
  'wedding-turn':["Miss Dot","Look at him hang on to that hat!"],
  'wedding-win':["Miss Dot","There goes my good hat. Oh, let it go. Look at her."],
  'wedding-after':["Miss Dot","That’s my hat full of cake she’s waving. Bless that child."],
  'offer-butter':["Basin Radio","Save the Roses. Wedding cake needs a ride. Darlene says no hot dogs."],
  'butter-start':["Darlene","I held that cake in my lap all the way from Walterboro. Your turn."],
  'butter-turn':["Darlene","Easy at the pink flags. Sixteen knots. Those roses are butter."],
  'butter-win':["Darlene","Three roses. I’ll take the ugly one. That’s the first one I ever made."],
  'butter-miss':["Darlene","Pass me a spoon. I can make that look like a gardenia."],
  'offer-stern':["Basin Radio","Stern First, Steamboat Creek. Who wants to teach Earl to park?"],
  'stern-start':["Earl","See that yellow float? Pull up to it. We’ll back in from there."],
  'stern-turn':["Earl","That’ll do. Reverse. Straight back between the fenders."],
  'stern-win':["Earl","My little girl wants to know why I don’t do it like that."],
  'stern-after':["Earl","Tater jumped out last time I parked. He stayed for you."],
  'offer-paper':["Basin Radio","Paper Route, off Edisto Beach. Run down the skiff with the Sunday paper."],
  'paper-start':["Skiff","Mama’s picture made the paper. That fool’s about to throw it across the creek!"],
  'paper-turn':["Skiff","Right there. Stay with him. I’ve got it by one corner."],
  'paper-win':["Skiff","Mama, you made the front page! No, ma’am. They got your good side."],
  'paper-after':["Skiff","They spelled Mama’s name right. Ruthie. Even got the E!"],
  'offer-pinball':["Basin Radio","Loose Change on the South Edisto. Five bumpers. Last quarter."],
  'pinball-start':["Skiff","Earl’s got the high score at the Pavilion. Somebody get his initials off there."],
  'pinball-turn':["Skiff","He’s getting up out of his chair!"],
  'pinball-win':["Skiff","Go on. Put your initials in. He’s had that machine since Easter."],
  'pinball-miss':["Skiff","Hold on. Shake that beach towel. I heard something hit the floor."],
  'offer-bridge':["Basin Radio","Bridge Tender on the Dawhoo. They’ve strung up the old draw for practice."],
  'bridge-start':["Salty Belle","Two gates. Wait for green. I held up a whole funeral one time."],
  'bridge-turn':["Salty Belle","One more to go. That green won’t last all afternoon."],
  'bridge-win':["Salty Belle","That little blue Ford’s first in line again. Lord, I used to know every car."],
  'bridge-miss':["Salty Belle","Red means wait, skipper. Even that funeral stopped."],
  'bridge-after':["Salty Belle","Hear that change rattling on the dash? We’re going to the Pavilion."],
  'offer-tow':["Basin Radio","Tow Me Home on the Combahee. One skiff. One dog. Both hardheaded."],
  'tow-start':["Wade","Motor quit. Tater won’t leave the boat. Reckon you can pull the both of us?"],
  'tow-turn':["Wade","Got your line! Pull this little boat through both gates."],
  'tow-win':["Wade","Tater, quit wagging. You’re rocking the boat. Thank you, skipper."],
  'tow-after':["Wade","Earl says you can back this thing in, too. Don’t you tell him I asked."],
  'offer-radio':["Basin Radio","Hot Mic off Otter Island. Whoever’s sitting on the button, kindly get up."],
  'radio-start':["Miss Dot","Earl’s got his elbow on the button again. Follow that racket."],
  'radio-turn':["Earl","Dot? I practiced what I was gonna say. I forgot it."],
  'radio-win':["Miss Dot","I heard you, Earl. Saturday’s fine."],
  'radio-after':["Miss Dot","Earl, you can have the picture. Come get it Saturday."],
  'offer-photo':["Basin Radio","Hold Still on the Coosaw. June’s down to her last picture."],
  'photo-start':["Miss June","Earl, scoot down by Dot. Y’all act like that seat’s got ants on it."],
  'photo-turn':["Miss June","Hold it right there. Nobody breathe."],
  'photo-win':["Miss June","He took her hand. I nearly missed it."],
  'photo-after':["Miss June","Well. I know where they’re going Saturday. Look at those two."]
};

const earlier={ticket:'paper',paper:'ticket',wedding:'butter',stern:'tow',
  tow:'stern',bridge:'pinball',radio:'photo',photo:'radio'};

function scene(id){
  return {id,name:saturday[id][0]};
}

export const saturdayOpenings=Object.keys(saturday).filter(id=>id.endsWith('-start'))
  .map(id=>[id.slice(0,-6),scene(id)]);

export function saturdayEnding({course,result,score},completed){
  const {id,marks}=course;
  if(result==='missed')return scene(id+'-miss');
  if(result!=='finished')return;
  if(id==='butter'&&score<marks.length)return {...scene('butter-miss'),quiet:true};
  const reply=scene(id+(earlier[id]&&completed?.(earlier[id])?'-after':'-win'));
  // June has just said “Nobody breathe.” Leave the shutter and Earl’s
  // open microphone a beat of their own, whichever outing came first.
  return id==='photo'||id==='radio'?{...reply,quiet:true}:reply;
}
