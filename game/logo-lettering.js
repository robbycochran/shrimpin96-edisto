// Any words in the shape of the Shrimpin' '96 logo. S H R I M P N 9 6 and
// the apostrophe are traced from the First Light cover, then straightened to
// a box 100 units tall. The rest are drawn to match their stems and slabs.
const traced={
"S":[[12.7,100.5,8.2,100.1,4.6,98.3,1.7,95.3,-0.2,91.2,-1.1,86.7,-1.3,79.2,0.5,69.3,2.5,63.2,3.7,62.1,9.7,60.3,15.3,59.1,16.4,59.3,16.7,60.3,14.7,70.5,
14.7,77,15.3,79,16.3,80.6,17.8,81.7,19.5,82.1,21.3,81.8,23.2,80.7,25,78.8,26.7,76.2,29.4,69,29.7,62.5,28,57.8,25,54.6,21.4,52.3,10.5,48.3,6.8,45.9,3.5,
42.8,1.3,39.7,-0.2,36,-0.8,33.5,-0.9,26.5,0.1,20.7,1.3,17.3,3.2,13.5,6.1,9.5,9.8,5.5,13.5,2.9,19.2,-0.1,23.1,-1.3,32,-2.7,35.3,-2.6,39.2,-1.7,43.5,1,
46.1,5.2,46.7,8.5,46.6,12.3,45.9,16.5,43.8,23.2,29.8,25,29.4,23.7,30.9,17.2,30.8,13.7,29.2,11.8,26.2,11.2,22.3,12.4,18.5,15.7,16,20.2,14.9,25,15.9,
29.3,18.3,32.3,21.2,33.8,30.3,36.7,33.9,38.3,37.7,40.9,40.3,43.7,42.7,48,44.1,52.2,44.6,59.8,44.1,65.8,42.6,72.7,39.9,79.7,35,87.1,31.5,91.1,26.7,95.1,
21.2,98.3,16.6,100]],"H":[[0.8,99.8,-0.2,99.6,-0.6,98.7,-0.8,88,-0.5,87,0.9,85.5,1.1,84.2,0.5,44.5,0.7,23.7,1.2,14.3,1,13.2,-0.7,11.6,-1.1,10.3,-0.6,
0.7,1,-0.3,11.5,-0.7,13.5,-0.6,14.4,0.3,14.6,10,12.7,13,12.5,26.5,12.7,37.7,13,38.7,14,39.1,28,37.9,29.3,36.8,28.9,15.5,28.1,13.5,25.7,11.9,25.1,11,
24.4,1.7,24.6,0.3,25.7,-0.1,30.8,-0.3,43.2,-0.3,44.6,0.8,44.6,3.7,44.5,12,44.1,12.7,42.3,13.7,41.9,14.8,41.8,59.5,42.6,79.3,43.4,81.2,45.8,83,46.3,84,
45.8,93.8,45,94.5,38.2,95,29.7,96.6,27.9,96.2,27.4,92.8,27.4,86.3,27.7,85.3,29.6,83.5,29.9,80.3,29.2,53,28.7,52.2,27.5,52,15.3,53,13.5,53.5,13,54.8,
13.4,80.7,14.1,83.2,16.8,85.3,17.2,86.1,16.8,96,15.8,96.8,8.3,97.9]],"R":[[41.7,100.2,34.3,100.1,33,99.3,16.7,63.2,14.5,59.9,13.7,60.6,13.2,63.3,13.2,
82.5,13.9,84.8,17,88.2,16.9,97.8,15.8,98.7,5.8,99.4,1.5,100.2,-0.2,99.6,0.1,88,2,86.2,2.4,84.8,2.2,28.2,2,16.5,1.2,15.2,-0.7,13.8,-1.1,12.8,-0.6,0.7,
0.2,-0.5,7,-1.3,12.8,-1.1,21,0.7,25.3,2.8,29.5,6,33.4,10.3,36.2,14.7,39.3,22.3,40.4,27.7,40.7,35.5,39.6,41.3,37.3,46.2,35.2,49,32.5,51.8,27.3,55,26.7,
56.3,37.7,83.3,39,85.5,41.7,87.4,42.4,88.5,42.8,99,42.5,99.8],[16,48.4,19.3,47,22.5,44.2,24.3,40.8,25.8,36.7,26.4,31,25.9,25.5,23.8,20.8,21.8,18.5,
19.3,16.8,16.5,16.2,15.2,16.7,14.4,18.5,13.8,31.2,13.8,46.5,14.3,48]],"I":[[2,100.2,0.2,99.9,-0.4,98.5,0.1,86.5,0.7,85.7,2.7,84.6,3.1,82.2,4,23.5,3.5,
15.5,2.6,14.3,0.5,13.3,-0.2,12,-0.4,0.5,0,-0.3,1,-0.6,18.8,-0.5,22.5,-0.1,23.3,1.3,21.9,12.7,21.4,13.5,19.5,14.5,18.9,15.8,16.5,47.5,15.9,64,15.9,82.5,
16.8,85.5,19.5,87.7,19.9,88.5,19.2,98.8,18.2,99.9,9.2,99.6]],"M":[[41.4,102.2,39.8,102.2,39.1,101,39.4,89.7,39.9,88.7,42.6,87,42.9,84.2,42.3,70,40.8,
52.3,39.8,50.2,38.6,51.5,35.7,60.3,29.5,84.6,28.8,85.6,28.2,85.2,27.3,83.3,15.6,52.5,14.8,51.5,14.2,51.7,13.2,60.8,12.7,79.3,13.3,84.5,14.3,85.8,16.1,
86.8,16.6,87.8,16.6,92.2,15.9,97.2,14.7,98.2,1.3,100,-0.1,99.3,0,87.5,0.3,86.7,2.2,85.3,2.6,83.2,2,54,2.4,29.3,2.6,15.5,2,14.1,-0.1,12.8,-0.6,11.5,
-0.3,1.2,0.5,-0.2,13.3,-0.9,14.9,0,24.6,34,26.4,39,27.2,39.9,28.2,38.8,30.5,29.7,39.5,1.5,40.7,0.8,48.2,0.1,56.2,-0.2,57.4,0.3,56.4,13.3,55.8,14.3,54,
15.3,53.4,16.8,52.8,42.2,53.8,76,54.8,84.2,55.7,85.6,58,87.1,58.6,88.2,58.6,99,57.5,100,50.5,100.6]],"P":[[1.7,100,0.3,99.9,-0.4,98.8,-1,86.7,-0.7,
85.7,1.5,84.2,1.9,83,0.5,45,1.5,17.2,0.9,15.2,-1.2,13.5,-1.6,12.2,-0.1,0.7,1,-0.3,8.2,-1.2,12.2,-1.5,19.3,-1.3,27.7,1.1,33,4.7,35.6,7.3,38.9,13,40,
15.7,41.4,22.5,41.6,33,40.8,39.2,39.3,44.5,36.7,50.3,34.3,53.7,30.8,57,24.3,60.6,20.3,61.5,16,61.5,15.2,62.2,15,71.8,15.8,81.7,16.9,83.8,19.7,85.2,
20.3,86.5,19.7,97.7,18.5,98.3,7.2,99.1],[16.2,49.8,19.8,48.2,22.2,46.1,25.1,41.8,26.7,37.2,27.6,28.8,27.4,24.8,25.9,20.3,23,16.5,20,14.8,17,14.6,15.5,
15.7,14.8,18.3,13.4,43.7,13.8,49,14.7,49.8]],"N":[[39.8,100.3,36.3,100.5,35.1,99.5,21.5,68.3,14.5,53.6,13.5,52.4,12.9,53,12.7,56.3,12,82,12.5,84.9,
15.7,88.3,15.1,97.3,14.6,98.2,13.7,98.6,1.3,99.9,0.2,99.7,-0.4,98.8,-0.2,87.2,2.3,84.7,2.9,81.7,2.9,58.5,4.1,22.8,3.8,15.5,3,14.4,0.8,13.2,0.4,12.3,
0.2,1.3,0.7,0.1,1.7,-0.4,7.5,-0.8,11.3,-0.4,13.5,-0.3,14.6,1,29,44.2,32.9,54.5,34,55.6,34.5,55,34.9,52.3,35.6,40,35.9,19.8,35.3,16.8,33,15.1,32.5,14,
32.6,2,33.8,0.9,38.5,0.4,46.3,0.1,47.7,1,47.3,14.2,45.5,16.7,45.2,19,43.9,65.5,43.9,80.2,44.5,98.8,43.7,100]],"’":[[3.1,38.8,2,38.9,1.4,37.8,1.6,33.2,
5.5,27.8,6.9,24.7,7.1,22.5,6.3,20.9,2,18.8,-0.4,15.8,-1.5,12,-1.6,8.2,-0.9,4.2,0.3,2,2.7,0.2,5.3,-0.2,7.5,-0.1,9.4,0.8,11.4,2.5,13,4.7,15.1,9.8,15.8,
13.2,15.8,17.3,14.2,24.7,12.4,28.5,9.1,33.3]],"9":[[17.1,99.8,12.7,99.8,9.8,98.9,5.5,95.9,2.9,93,0.7,89.2,0,87,-0.9,79.3,-0.4,75.7,0.2,74.3,1,73.8,
13.5,70.7,14.1,71.7,13.3,79.3,14.3,82.3,15.5,83.9,16.8,84.7,18.5,85,20,84.4,22.8,81,25.2,73.8,27.1,61.7,27.5,55,26.5,54.6,20.7,58.4,16,59.2,10.5,58,8,
56.7,5.5,54.5,1.5,48.5,-0.4,42.7,-1,34.7,0.2,24.5,2.8,15.3,7.1,7.8,9.5,5.1,12.3,2.9,18,0.5,23.8,0,28.3,0.9,33,3,36.5,5.8,39,8.8,41,12.8,41.9,16,42.6,
26.2,40.4,47.3,38,62.8,34.7,75.5,32.2,82.5,28.4,90,25.2,94.3,22.8,96.7,19.7,98.9],[21.7,45.7,24.7,43.9,26.4,41.2,28.4,35.5,29.3,30.7,29.5,27.2,29.1,21,
27.8,16.5,25.2,13.5,23.3,12.7,21.6,12.8,18,15.6,16.1,19.2,14.6,24.5,13.6,32.7,14,37.8,15.7,42.7,18.5,45.3]],"6":[[23.2,99.8,19.8,99.8,16.5,99.1,12.5,
97.3,8.2,94.2,3,87.5,-0.2,79,-1.6,69.7,-2,61.3,-1.3,49.2,0.6,34.7,3,25.7,5,20.2,9.8,11.2,12.2,8.2,16.3,4.2,22.7,0.8,27.2,0.1,31.5,0.8,34.7,2.2,37.7,5,
39.5,8.7,40.3,11.7,40.5,17.5,39.8,22.7,39.6,24.3,38.8,25.1,28.5,26.6,28,25.5,28.3,19.8,27.9,16,26,13.4,23.2,12.6,20.3,14.3,18.3,16.8,16,22.2,14.3,29,
13.4,35.5,13.6,38.8,14.7,38.9,18.8,36,23,34.7,27.2,35.2,31.3,36.8,35.7,40.4,38.6,44.5,41.3,51.3,42.5,57.3,42.9,65.2,42.2,73.7,40.5,82,38.1,87.8,35.3,
92.7,30.5,97.3,28.2,98.6],[21.8,87.2,24.7,85.5,26.4,82,27.9,74,28.3,64.7,27.6,57,26.1,52.5,24.7,50.4,23.2,49.1,21.2,48.5,19.5,48.7,16.5,51,14.5,54.8,
13.2,62,12.8,69.5,13.3,76,15.4,82.8,18.2,86.3,20,87.1]]
};
const drawn={
A:['M14 0H33L45 87L48 89V100H30V89L33 87L31 74H17L15.5 87L18 89V100H-1V89L2 87ZM19 60H29.5L24.3 20Z'],
B:['M0 0H23C39 0 43 11 43 24C43 36 39 43 33 48C41 52 45 61 45 73C45 91 38 100 23 100H0V87L2 85V15L0 13ZM15 15V41H19C26 41 29 36 29 28C29 19 26 15 20 15ZM15 55V85H20C27 85 31 81 31 70C31 59 27 55 20 55Z'],
C:['M43 34L30 36V27C30 18 28 13.5 23 13.5C16 13.5 14 25 14 50C14 76 16 86.5 23 86.5C28 86.5 30 81 30 73V65L43 62V72C43 91 35 100 22 100C6 100 -1 82 -1 50C-1 18 7 0 24 0C37 0 44 9 44 23Z'],
D:['M0 0H20C38 0 46 17 46 49C46 83 37 100 19 100H0V87L2 85V15L0 13ZM15 15V85H18C28 85 31 74 31 49C31 26 28 15 19 15Z'],
E:['M0 0H39L40 25L29 27L27 15H15V42H23L24 36H34V64H24L23 57H15V85H28L31 70L42 72L41 100H0V87L2 85V15L0 13Z'],
F:['M0 0H39L40 25L29 27L27 15H15V43H23L24 37H34V65H24L23 58H15V85L18 87V100H0V87L2 85V15L0 13Z'],
G:['M43 34L30 36V27C30 18 28 13.5 23 13.5C16 13.5 14 25 14 50C14 77 16 86.5 22 86.5C27 86.5 30 82 30 74V63H23V50H44V100H34L32 93C29 98 26 100 20 100C6 100 -1 82 -1 50C-1 18 7 0 24 0C37 0 44 9 44 23Z'],
J:['M17 0H37V13L35 15V72C35 91 28 100 16 100C4 100 -1 91 -1 77V69L12 66V76C12 83 13 86.5 16.5 86.5C21 86.5 22 81 22 73V15L17 13Z'],
K:['M0 0H17V13L15 15V41L27 15L25 13V0H44V13L41.5 15L29 46L43 86L46 88V100H31L19 63L15 71V85L17 87V100H0V87L2 85V15L0 13Z'],
L:['M0 0H17V13L15 15V85H26L29 67L40 69V100H0V87L2 85V15L0 13Z'],
O:['M22 0C37 0 45 18 45 50C45 82 37 100 22 100C7 100 -1 82 -1 50C-1 18 7 0 22 0ZM22 14C16 14 14 27 14 50C14 73 16 86 22 86C28 86 30 73 30 50C30 27 28 14 22 14Z'],
Q:['M22 0C37 0 45 18 45 50C45 82 37 100 22 100C7 100 -1 82 -1 50C-1 18 7 0 22 0ZM22 14C16 14 14 27 14 50C14 73 16 86 22 86C28 86 30 73 30 50C30 27 28 14 22 14Z','M19 66L30 62L48 103L35 107Z'],
T:['M-1 0H42V27L31 29L29 15H28V85L31 87V100H11V87L14 85V15H12L10 29L-1 27Z'],
U:['M0 0H17V13L15 15V72C15 82 17 86 22 86C28 86 30 82 30 72V15L28 13V0H46V13L44 15V72C44 91 36 100 22.5 100C9 100 2 91 2 72V15L0 13Z'],
V:['M-1 0H17V13L15 15L23 68L31 15L28 13V0H47V13L44 15L30 100H16L2 15L-1 13Z'],
X:['M0 0H17V13L15.5 15L22 35L29 15L27 13V0H45V13L42.5 15L30 50L43 85L46 87V100H27V87L29 85L22 64L15 85L17 87V100H-1V87L1.5 85L14 50L2 15L0 13Z'],
Y:['M-1 0H16V13L14 15L22.5 42L31 15L28 13V0H46V13L43.5 15L30 58V85L32 87V100H13V87L15 85V58L1.5 15L-1 13Z'],
Z:['M1 0H42V14L18 85H28L31 69L42 71V100H-1V87L23 15H14L12 30L1 28Z'],
0:['M22 0C37 0 44 18 44 50C44 82 37 100 22 100C7 100 -1 82 -1 50C-1 18 7 0 22 0ZM22 14C16 14 14 27 14 50C14 73 16 86 22 86C27 86 29 73 29 50C29 27 27 14 22 14Z'],
1:['M10 12C14 10 17 6 18 0H28V85L31 87V100H10V87L13 85V27L3 31L1 18Z'],
2:['M-1 33V25C-1 9 7 0 21 0C35 0 42 9 42 25C42 45 27 62 18 85H29L32 70L43 72V100H-1V88C5 62 28 42 28 25C28 17 26 13.5 21 13.5C16 13.5 13 17 13 26V31Z'],
3:['M0 30V24C0 9 8 0 21 0C35 0 42 8 42 24C42 36 38 43 31 47C39 51 44 60 44 72C44 90 36 100 21 100C7 100 -1 91 -1 76V69L12 66V75C12 83 15 86.5 21 86.5C27 86.5 29 82 29 71C29 60 25 54 17 54H14V41H17C24 41 28 35 28 25C28 17 26 13.5 21 13.5C16 13.5 13 17 13 25V28Z'],
4:['M21 0H37V60H45V75H37V85L39 87V100H20V87L23 85V75H-1V61ZM23 60V27L12 60Z'],
5:['M3 0H41V15H17L16 37C19 35 22 34 25 34C38 34 45 46 45 65C45 88 36 100 21 100C7 100 -1 91 -1 77V70L12 67V76C12 83 15 86.5 20 86.5C27 86.5 30 80 30 66C30 53 27 47 22 47C19 47 17 49 15 52L2 50Z'],
7:['M0 0H43V14C34 40 29 65 29 100H13C13 66 19 40 27 15H13L11 30L0 28Z'],
8:['M22 0C36 0 43 9 43 24C43 35 39 43 33 48C41 53 45 62 45 73C45 91 36 100 22 100C7 100 -1 91 -1 73C-1 62 3 53 11 48C5 43 1 35 1 24C1 9 8 0 22 0ZM22 13C17 13 15 17 15 26C15 36 17 41 22 41C27 41 29 36 29 26C29 17 27 13 22 13ZM22 55C16 55 14 61 14 71C14 81 16 87 22 87C28 87 30 81 30 71C30 61 28 55 22 55Z'],
'&':['M20 0C31 0 37 8 37 21C37 33 31 40 24 46L35 68C37 64 38 60 38 54H50C50 65 47 74 42 82L51 100H35L32 94C28 98 24 100 18 100C5 100 -1 90 -1 76C-1 62 5 54 13 48C8 40 5 32 5 22C5 8 10 0 20 0ZM20 12C17 12 16 16 16 22C16 27 18 32 20 36C24 32 26 27 26 21C26 15 24 12 20 12ZM18 58C14 62 12 67 12 74C12 82 14 87 19 87C22 87 25 85 27 82Z'],
'!':['M3 0H21L17 66H7Z','M4 80H20V100H4Z'],'×':['M1 38L10 29L22 43L34 29L43 38L31 52L43 66L34 75L22 61L10 75L1 66L13 52Z'],'.':['M1 83H18V100H1Z'],'-':['M0 43H24V58H0Z'],
'?':['M-1 33V25C-1 9 7 0 21 0C35 0 42 9 42 25C42 46 28 48 28 66H14C14 45 28 40 28 25C28 17 26 13.5 21 13.5C16 13.5 13 17 13 26V31Z','M13 80H29V100H13Z']
};
const numbers=/-?\d*\.?\d+/g;
// Turn a drawing into closed runs of points, so a curve can bend them.
function points(d){
  const runs=[];let run,x=0,y=0;
  const go=(a,b)=>{
    const n=Math.max(1,Math.ceil(Math.hypot(a-x,b-y)/9));
    for(let i=1;i<=n;i++)run.push([x+(a-x)*i/n,y+(b-y)*i/n]);
    x=a;y=b;
  };
  for(const [,c,rest] of d.matchAll(/([MLHVCZ])([^MLHVCZ]*)/g)){
    const v=(rest.match(numbers)||[]).map(Number);
    if(c==='M'){runs.push(run=[[x=v[0],y=v[1]]])}
    else if(c==='L')go(v[0],v[1]);else if(c==='H')go(v[0],y);else if(c==='V')go(x,v[0]);
    else if(c==='C'){
      const [a,b,e,f,g,h]=v,x0=x,y0=y;
      for(let i=1;i<=10;i++){const t=i/10,u=1-t;run.push([u*u*u*x0+3*u*u*t*a+3*u*t*t*e+t*t*t*g,u*u*u*y0+3*u*u*t*b+3*u*t*t*f+t*t*t*h])}
      x=g;y=h;
    }else go(...run[0]);
  }
  return runs;
}
const glyphs={};
for(const [ch,runs] of Object.entries(traced))glyphs[ch]=[runs.map(r=>Array.from({length:r.length/2},(_,i)=>[r[i*2],r[i*2+1]]))];
for(const [ch,list] of Object.entries(drawn))glyphs[ch]=list.map(points);
// An upside down M makes the W, and a low apostrophe the comma.
glyphs.W=glyphs.M.map(p=>p.map(r=>r.map(([x,y])=>[58-x,100-y])));
glyphs[',']=glyphs['’'].map(p=>p.map(r=>r.map(([x,y])=>[x,y+80])));
glyphs["'"]=glyphs['‘']=glyphs['’'];
const wide=Object.fromEntries(Object.entries(glyphs).map(([ch,parts])=>[ch,Math.max(...parts.flat(2).map(p=>p[0]))]));
// The same letters in one flat color on a straight line, 100 units tall, for
// words the menu prints on paper. Each path fills with the evenodd rule.
export function plainLine(text){
  const paths=[];
  let at=0;
  for(const ch of text.toUpperCase()){
    if(ch===' '){at+=24;continue}
    for(const part of glyphs[ch]){
      const path=new Path2D();
      for(const run of part){run.forEach(([x,y],i)=>path[i?'lineTo':'moveTo'](at+x,y));path.closePath()}
      paths.push(path);
    }
    at+=wide[ch]+GAP;
  }
  return {width:at-GAP,paths};
}
export const canLetter=text=>!!text.trim()&&[...text.toUpperCase()].every(ch=>ch===' '||glyphs[ch]);

// Sizes in the same units: letter scales, spacing, shadow and ink line.
const CAP=1.24,SMALL=.95,GAP=8,LINE=3;
export const DROP=15;
const scratch=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
export const inks={face:'#0f47ee',side:'#ffee05',line:'#0a0b14',edge:'#fbf6e6'};
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));


// Set the words along the logo's own curve. The letters shrink a little as
// they climb, and a year at the end stands level after them. Arch is how much
// of that climb to keep: a long, low space needs less.
function lay(text,gap=GAP,arch=1){
  const words=text.trim().toUpperCase().split(/\s+/),last=words.length-1;
  const year=last&&/^['’‘]?\d+$/.test(words[last])?words.pop():'';
  const list=[],out=[];
  let at=0;
  words.forEach((word,n)=>{
    if(n)at+=20;
    [...word].forEach((ch,i)=>{
      const cap=!i&&word.length>1;
      list.push({ch,at,cap});
      at+=wide[ch]*(cap?CAP:SMALL)+(cap?.6:1)*gap;
    });
  });
  // The curve starts at the second letter, as it does in the logo.
  const from=list[1]?.at??0,span=Math.max(60,at-from),climb=arch*Math.min(1.35,Math.max(.3,span/303));
  const curve=(x,flat,rise,power)=>{
    const t=(x-from)/span;
    return t<0?flat-(x-from)*.25:flat-rise*climb*(1-(1-Math.min(1,t))**power);
  };
  const top=x=>curve(x,0,22,4.5),bottom=x=>curve(x,100,38,1.9);
  for(const {ch,at:x0,cap} of list){
    const lean=cap?.25:.285-.075*Math.min(1,Math.max(0,(x0-from)/span));
    if(cap){
      const more=(CAP-1)*100,low=bottom(x0)+more*.25,high=top(x0)-more*.7;
      const slope=x0<=from?-.25:(bottom(x0+30)-bottom(x0))/30;
      out.push({ch,place:(x,y)=>[x0+x*CAP+lean*(1-y)*(low-high),high+(low-high)*y+slope*x*CAP]});
    }else out.push({ch,place:(x,y)=>{
      const base=x0+x*SMALL,high=top(base),low=bottom(base);
      return [base+lean*(1-y)*(low-high),high+(low-high)*y];
    }});
  }
  const high=top(at)-5;
  at+=6;
  for(const ch of year){
    const x0=at;
    out.push({ch,place:(x,y)=>[x0+x*1.18+.25*(1-y)*118,high+118*y]});
    at+=wide[ch]*1.18+gap*(/[’'‘]/.test(ch)?.3:1.1);
  }
  return out;
}
const grid=(x,y)=>{
  let h=Math.imul(x,374761393)+Math.imul(y,668265263)|0;
  h=Math.imul(h^h>>>13,1274126177);
  return ((h^h>>>16)>>>0)/4294967296;
};
function noise(x,y){
  const i=Math.floor(x),j=Math.floor(y);
  let u=x-i,v=y-j;
  u*=u*(3-2*u);v*=v*(3-2*v);
  const a=grid(i,j),b=grid(i,j+1);
  return (a+(grid(i+1,j)-a)*u)*(1-v)+(b+(grid(i+1,j+1)-b)*u)*v;
}
const step=(a,b,x)=>{x=Math.min(1,Math.max(0,(x-a)/(b-a)));return x*x*(3-2*x)};

const bounds=list=>{
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
  for(const [x,y] of list){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y)}
  return [x0,y0,x1,y1];
};
// The outlines of a line of words, and the box round them, before any ink.
function outline(text,gap,arch){
  const letters=lay(text,gap,arch);
  for(const l of letters){
    l.parts=glyphs[l.ch].map(part=>part.map(run=>run.map(([x,y])=>l.place(x,y/100))));
    l.box=bounds(l.parts.flat(2));
  }
  return {letters,box:bounds(letters.flatMap(({box:[a,b,c,d]})=>[[a,b],[c,d]]))};
}
// Words over moving water need more air between the letters.
const OPEN=11;
// The pale rim outside the ink line of an animated letter.
export const RIM=6;
export const lineBox=(text,gap=OPEN)=>outline(text,gap).box;
// How wide those words are for their height.
export function shapeOf(text){
  const [x0,y0,x1,y1]=outline(text,OPEN).box,pad=(LINE+RIM)*2;
  return (x1-x0+pad+DROP*.6)/(y1-y0+pad+DROP);
}
// Draw each letter apart from the rest for letter-show.js, which can then move
// them one by one. Red is the letter, green adds its ink line and blue adds the
// pale rim. Reach leaves room for a shadow that many times as deep as usual.
// Sizes are in the letters' own units, and scale is pixels per unit.
export function letterSheet(canvas,text,scale,gap=OPEN,reach=0){
  const {letters,box}=outline(text,gap),pad=LINE+RIM+3,limit=2048;
  let x=0,y=0,tall=0,across=0;
  for(const l of letters){
    const [a,b,c,d]=l.box,w=Math.ceil((c-a+pad*2+DROP*.6*reach)*scale),h=Math.ceil((d-b+pad*2+DROP*reach)*scale);
    if(x+w>limit){x=0;y+=tall;tall=0}
    Object.assign(l,{left:a-pad,top:b-pad,x,y,w,h});
    x+=w;across=Math.max(across,x);tall=Math.max(tall,h);
  }
  canvas.width=across;canvas.height=y+tall;
  const ctx=canvas.getContext('2d');
  ctx.globalCompositeOperation='lighter';ctx.lineJoin='round';
  for(const l of letters){
    ctx.setTransform(scale,0,0,scale,l.x-l.left*scale,l.y-l.top*scale);
    for(const [color,line] of [['#f00',0],['#0f0',LINE],['#00f',LINE+RIM]]){
      ctx.fillStyle=ctx.strokeStyle=color;ctx.lineWidth=line*2;
      for(const part of l.parts){
        ctx.beginPath();
        for(const run of part){run.forEach(([a,b],i)=>ctx[i?'lineTo':'moveTo'](a,b));ctx.closePath()}
        ctx.fill('evenodd');
        if(line)ctx.stroke();
      }
    }
  }
  return {box,letters:letters.map(({left,top,x:u,y:v,w,h,box:b})=>({left,top,x:u,y:v,w,h,box:b}))};
}
// Paint the words centered in the canvas, as large as they fit. Open words
// have the spacing of the titles over the water. Only paints one letter in its
// place, so the cover can move them apart.
export function drawLettering(canvas,text,{width,height,colors=inks,open=false,arch,only,ratio=Math.min(3,devicePixelRatio||1)}){
  const over=width*ratio<500?1.5:1,k=ratio*over,W=Math.ceil(width*k),H=Math.ceil(height*k),{letters:all,box}=outline(text,open?OPEN:GAP,arch);
  const letters=only===undefined?all:[all[only]];
  // A thin rim disappears on small words. Letters painted apart would cover
  // each other with theirs.
  const rim=only!==undefined?1:width<330?8:4,pad=LINE+rim+2,slide=f=>[DROP*.6*f,DROP*f];
  let [x0,y0,x1,y1]=box;
  x0-=pad;y0-=pad;x1+=pad+DROP*.6;y1+=pad+DROP;
  const s=Math.min(W/(x1-x0),H/(y1-y0)),ox=(W-s*(x1-x0))/2-x0*s,oy=(H-s*(y1-y0))/2-y0*s;
  // Keep one small stencil per letter.
  for(const l of letters){
    const [a,b,c,d]=l.box;
    l.left=Math.floor(a*s+ox)-1;l.top=Math.floor(b*s+oy)-1;
    l.mask=scratch(Math.ceil(c*s+ox)-l.left+2,Math.ceil(d*s+oy)-l.top+2);
    const m=l.mask.getContext('2d');
    for(const part of l.parts){
      m.beginPath();
      for(const run of part){
        run.forEach(([x,y],i)=>m[i?'lineTo':'moveTo'](x*s+ox-l.left,y*s+oy-l.top));
        m.closePath();
      }
      m.fill('evenodd');
    }
  }
  // One layer each for the rim, the ink, the shadow, the line round the
  // face and the face. A later letter cuts its line out of the one before.
  const layer=()=>scratch(W,H).getContext('2d',{willReadFrequently:true});
  const [rimmed,inked,sided,lined,faced]=Array.from({length:5},layer);
  const stamp=(c,l,x,y)=>c.drawImage(l.mask,l.left+x*s,l.top+y*s),turns=s<.5?14:s<1.2?22:40;
  // Thicken each letter once, then slide the thick copy along the shadow.
  const fat=(l,r)=>{
    const room=Math.ceil(r*1.15*s)+2,c=scratch(l.mask.width+room*2,l.mask.height+room*2),m=c.getContext('2d');
    for(let a=0;a<turns;a++)m.drawImage(l.mask,room+(r*Math.cos(a*2*Math.PI/turns)+r*.08)*s,room+(r*Math.sin(a*2*Math.PI/turns)+r*.1)*s);
    m.drawImage(l.mask,room,room);
    return (ctx,x,y)=>ctx.drawImage(c,l.left-room+x*s,l.top-room+y*s);
  };
  const cut=(c,f,x,y)=>{c.globalCompositeOperation='destination-out';f(c,x,y);c.globalCompositeOperation='source-over'};
  const steps=Math.max(4,Math.ceil(DROP*s/1.5));
  for(const l of letters){
    l.ink=fat(l,LINE);
    const edge=fat(l,LINE+rim);
    for(let i=0;i<=steps;i++){const at=slide(i/steps);edge(rimmed,...at);l.ink(inked,...at)}
    cut(sided,l.ink,...slide(1));
    for(let i=steps;i>=0;i--)stamp(sided,l,...slide(i/steps));
  }
  for(const l of letters){l.ink(lined,0,0);cut(faced,l.ink,0,0);stamp(faced,l,0,0)}
  const sheet=scratch(W,H);
  marker(sheet,[rimmed,inked,sided,lined,faced],colors,s,k,37);
  canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);
  Object.assign(canvas.style,{width:width+'px',height:height+'px'});
  const ctx=canvas.getContext('2d');
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(sheet,0,0,canvas.width,canvas.height);
}

// Trace the layers with an unsteady hand, then color them in. The color
// follows its line loosely, so the line runs thick and thin.
function marker(sheet,layers,colors,s,k,seed){
  const W=sheet.width,H=sheet.height,ctx=sheet.getContext('2d'),out=ctx.createImageData(W,H),to=out.data;
  const masks=layers.map(c=>c.getImageData(0,0,W,H).data);
  const read=(m,x,y)=>{
    const i=Math.floor(x),j=Math.floor(y);
    if(i<0||j<0||i>=W-1||j>=H-1)return 0;
    const u=x-i,v=y-j,n=(j*W+i)*4+3;
    return ((m[n]*(1-u)+m[n+4]*u)*(1-v)+(m[n+W*4]*(1-u)+m[n+W*4+4]*u)*v)/255;
  };
  const face=rgb(colors.face),side=rgb(colors.side),line=rgb(colors.line),edge=rgb(colors.edge),pixel=[0,0,0];
  // Halftone dots by hand: a tilted grid that wanders, with each dot a little
  // off its spot and its own size. They never get too fine to see.
  const pitch=Math.max(s*3.2,k*1.6)/s,soft=.8/(pitch*s);
  const dots=(a,b,size)=>{
    const x=a+noise(a/11,b/11)*3,y=b+noise(a/11+50,b/11+50)*3;
    const u=(x*.82-y*.57)/pitch,v=(x*.57+y*.82)/pitch,i=Math.floor(u),j=Math.floor(v);
    const spot=size*(.55+.8*grid(i+29,j+29));
    const away=Math.hypot(u-i-.5-(grid(i+3,j+3)-.5)*.26,v-j-.5-(grid(i+71,j+71)-.5)*.26);
    return step(0,.06,spot)*(1-step(spot-soft,spot+soft,away));
  };
  // The hand never strays far. Skip the open paper between the words.
  const reach=Math.ceil(s*2+1),bare=(x,y)=>x<0||y<0||x>=W||y>=H||!masks[0][(y*W+x)*4+3];
  for(let y=0,n=0;y<H;y++)for(let x=0;x<W;x++,n+=4){
    if(bare(x,y)&&bare(x-reach,y)&&bare(x+reach,y)&&bare(x,y-reach)&&bare(x,y+reach))continue;
    const a=x/s+seed,b=y/s+seed*.7;
    const wx=(noise(a/40,b/40)-.5)*2+(noise(a/17,b/17+40)-.5)*.6+(noise(a/5,b/5+80)-.5)*.15;
    const wy=(noise(a/40+90,b/40)-.5)*1.7+(noise(a/17+90,b/17+40)-.5)*.6+(noise(a/5+90,b/5+80)-.5)*.15;
    const lx=x+wx*s,ly=y+wy*s,cx=x+(wx*.72+.35)*s,cy=y+(wy*.72-.2)*s;
    const ink=read(masks[1],lx,ly),rim=Math.max(read(masks[0],lx,ly),ink);
    if(rim<=0)continue;
    const g=Math.min(ink,read(masks[2],cx,cy)),round=read(masks[3],lx,ly),f=Math.min(round,read(masks[4],cx,cy));
    for(let c=0;c<3;c++)pixel[c]=edge[c]+(line[c]-edge[c])*ink;
    if(g>0){
      // A few fine specks gather along the bottom of the shadow.
      const low=1-read(masks[2],cx+s*2,cy+s*7);
      const speck=low>0?.45*dots(a,b,low*(.12+.24*noise(a/9+23,b/9+23))):0;
      for(let c=0;c<3;c++)pixel[c]+=(side[c]+(line[c]-side[c])*speck-pixel[c])*g;
    }
    if(round>0){
      for(let c=0;c<3;c++)pixel[c]+=(line[c]-pixel[c])*round;
      // Tight dots over a bright face, thinning out in patches like the cover.
      const size=.2+.2*noise(a/13+11,b/13+11)+.09*step(.2,.9,y/H);
      const tone=(1.05-.424*dots(a,b,size))*(.93+.14*noise(a/21+31,b/21+31));
      for(let c=0;c<3;c++)pixel[c]+=(face[c]*tone-pixel[c])*f;
    }
    for(let c=0;c<3;c++)to[n+c]=pixel[c];
    to[n+3]=rim*255;
  }
  ctx.putImageData(out,0,0);
}
