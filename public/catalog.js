// Services, prices and rush fees. The site shows these and the server charges from them.
// Keep the order inside a category when you edit: a service's id is its category plus its position.
const list = [
 {id:'wifi',n:'Wi-Fi & network',s:[['Fix slow or dropping Wi-Fi','Signal check, channel tuning and access point reset',110],['Set up a router or firewall','Install, secure and document one device',165],['Add an access point','Mount and configure one unit you supply',140]]},
 {id:'pc',n:'Computers',s:[['Computer won’t start or is slow','Diagnose and repair one PC or Mac',95],['New computer setup','Unbox, update, install apps and move files',120],['Parts swap','Fit a drive, memory or battery you supply',85]]},
 {id:'mail',n:'Email & accounts',s:[['Locked out or can’t sign in','Restore access and set up two-step sign-in',70],['Email not sending or syncing','Fix one mailbox on all its devices',75],['New hire accounts','Create logins, email and shared access for one person',90]]},
 {id:'server',n:'Servers & backup',s:[['Server down','Priority diagnosis and service restore',240],['Set up backups','Configure, run and test a restore',195],['File share problems','Fix access, permissions or mapped drives',130]]},
 {id:'sec',n:'Security',s:[['Virus or pop-up cleanup','Scan, remove and patch one computer',125],['Suspicious email or breach check','Review accounts, reset access, list next steps',180],['Security tune-up','Updates, antivirus and sign-in review for up to 5 devices',210]]},
 {id:'print',n:'Printers',s:[['Printer offline or jamming','Get one printer working again',80],['Install a printer or scanner','Connect and set up for up to 5 computers',95],['Label or receipt printer','Set up drivers and test with your app',90]]},
 {id:'phone',n:'Phones & video',s:[['Desk phone trouble','Fix or re-register up to 3 phones',85],['Meeting room setup','Camera, mic and display for one room',175],['Point-of-sale help','Get one register or card reader connected',115]]},
 {id:'cable',n:'Cabling & install',s:[['Run a network drop','One cable, terminated and tested',150],['Tidy a network closet','Label, dress and document one rack',220],['Mount a camera or display','Install one unit you supply',135]]},
];
list.forEach(c => c.s.push(['Not sure? Diagnostic visit', 'A pro finds the problem and tells you what it takes to fix', 65]));
export const CATS = list.map(c => ({ id: c.id, n: c.n, s: c.s.map(([n, d, p], i) => ({ id: c.id + i, cat: c.id, n, d, p })) }));
export const SERVICES = Object.fromEntries(CATS.flatMap(c => c.s).map(s => [s.id, s]));
export const WHEN = { asap: ['As soon as possible', 60], today: ['Today', 25], sched: ['Pick a time', 0] };
export const ETAS = ['Within 1 hour', 'Within 2 hours', 'Later today', 'Tomorrow', 'At the scheduled time'];
