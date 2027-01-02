export const guides = [
  ['A drawer without drilling','A shallow clamp drawer needs more than an empty edge. Check for a steel frame, a bevel or a cable channel below the top.','Tape a cardboard drawer beneath the desk. Sit down, cross your legs and turn your chair before picking a location.','Measure the flat lip','Mock up the drawer','Check knee room','Clear the frame','Test the reach','Compare clamp depths'],
  ['A better cable route','A neat cable bundle can turn a five-minute laptop swap into a chore. Trace each cable from device to socket first.','Group permanent runs separately from charging leads. Leave a service loop and unplug one device to test the route.','Trace each lead','Split the bundles','Label both ends','Leave some slack','Try a laptop swap','Hide the spare length'],
  ['The one-tray reset','A catchall grows until it fills the desk. Start with the items you actually picked up yesterday.','Lay those items on paper and trace the smallest useful rectangle. Choose a tray that fits it and give everything else a home away from the desk.','Audit yesterday','Trace the footprint','Sort loose tools','Limit the tray','Keep one pen','Reset before leaving'],
  ['A compact laptop station','On a narrow desk, a laptop stand can take up the space you wanted for a keyboard. Map both footprints before buying.','Fold a sheet to the size of the stand base. Place it behind the keyboard and check the lid swing, side ports and ventilation gaps.','Map the stand','Fit the keyboard','Open the lid','Keep ports clear','Check the vents','Test a folded mockup'],
  ['A hidden headset hook','A hook works best where the headphones can hang freely without catching a sleeve or hitting a drawer.','Hold the headset under each corner. Try the full chair turn and drawer travel. Pick a rounded support wide enough for the headband.','Choose a corner','Try a full turn','Clear the drawer','Protect the band','Check cord length','Test seated reach'],
  ['A swivel tray that fits','A rotating tray needs a clear arc. The open and closed positions alone can hide a collision halfway through.','Cut a paper template and hold a pencil at the pivot point. Sweep the entire arc past the desk leg, chair arm and cables.','Mark the pivot','Trace the arc','Avoid the chair','Check halfway','Plan cable clearance','Compare tray shapes'],
  ['Room for a paper notebook','A keyboard centered on the screen often pushes handwriting to the very edge of the desk. Make a separate writing layout.','Open the notebook flat. Slide the keyboard away and mark where its back edge lands. Keep this strip free of permanent accessories.','Open both pages','Park the keyboard','Mark a clear strip','Move the mouse','Try a full line','Switch layouts'],
  ['A tidy charging corner','A pile of adapters is hard to use when every lead looks the same. Sort by device and keep only the daily set within reach.','Place the largest device first. Route each lead through a removable clip and confirm that the connector stays put when unplugged.','Sort by device','Start with the tablet','Place the clips','Test one hand','Label adapters','Store backup leads'],
  ['Storage for a shared desk','Shared drawers get messy when personal items and common tools compete for space. Divide the contents by owner.','Use one removable pouch per person. Keep shared supplies in a visible central tray and rehearse a changeover with a clear desktop.','Separate supplies','Pack a work pouch','Label by owner','Place shared tools','Time the handoff','Clear the surface'],
  ['Make a lamp fit','Lamp bases take valuable space on a small desk. A clamp may save room if the edge is clear and the surface is compatible.','Mock up the arm with two rulers. Check the full swing against the monitor and wall, then look for reflections on a dark screen.','Map the base','Check edge space','Mock up the arm','Avoid reflections','Test the swing','Leave wall clearance'],
  ['A desk for two hobbies','A craft project can make a work desk unusable the next morning. Give each activity a removable kit.','Use a flat tray for parts and a lidded box for tools. Test whether the unfinished project fits on a shelf without moving the parts.','Build two kits','Sort tiny parts','Measure the shelf','Save work in progress','Try a tray swap','Pack loose tools'],
  ['A cleaner video call setup','The camera sees a different room from the one you see. Open a local camera preview and inspect the edges of the frame.','Move distracting objects beyond the crop. Mark the webcam position and save a reference photo so you can repeat the setup.','Check the crop','Move distractions','Mark camera height','Try window light','Save a reference','Repeat the framing'],
  ['Organize a deep drawer','Deep storage buries small tools. Empty the drawer and sort items by how often you need them.','Place daily tools in a shallow lift-out insert. Put spares below it and leave a finger gap so the insert comes out easily.','Empty the drawer','Sort by frequency','Fit an insert','Leave a finger gap','Store spares below','Try a quick lift'],
  ['A moving desk cable check','A standing desk changes the distance between fixed sockets and moving devices. Check the full range before fastening any cable.','Follow the desk instructions. Move slowly while watching for tension and pinch points. Stop if a lead pulls tight and adjust the route.','Identify fixed points','Trace moving leads','Check both heights','Watch the frame','Allow free movement','Review the route'],
  ['Choose storage by reach','A shelf, drawer and rotating tray solve different problems. Count how often you reach for each item during one typical session.','Keep frequent tools in easy reach. Try a temporary box for occasional items and move rarely used supplies to a shelf. Repeat the count tomorrow.','Count each reach','Compare three zones','Test a box','Move rare items','Keep tools close','Repeat tomorrow'],
]
export const pins = Array.from({length:90}, (_,i) => {
  const guide = i % guides.length
  const variant = Math.floor(i / guides.length)
  const [topic, intro, action, ...hooks] = guides[guide]
  return {id:i+1, day:1+Math.floor(i/3), guide, variant, topic, hook:hooks[variant], description:variant%2 ? action : intro}
})

export type Result = {views:number, clicks:number, sales:number, euros:number}
export function totals(rows:Result[]) {
  const sum = rows.reduce((a,b)=>({views:a.views+b.views, clicks:a.clicks+b.clicks, sales:a.sales+b.sales, euros:a.euros+b.euros}),{views:0,clicks:0,sales:0,euros:0})
  return {...sum, ctr:sum.views ? 100*sum.clicks/sum.views : null}
}

export function link(value:string) {
  if (!/^https:\/\//i.test(value)) return ''
  try {
    const url = new URL(value)
    return url.username || url.password ? '' : url.href
  } catch { return '' }
}

export function website(offers:Record<number,string>) {
  const articles = guides.map(([title,intro,action,...checks],i)=>{
    const href = link(offers[i] || '').replaceAll('&','&amp;').replaceAll('"','&quot;')
    return `<article id="guide-${i+1}"><small>FIELD NOTE / ${i+1}</small><h2>${title}</h2><p>${intro}</p><p>${action}</p><h3>Try it at your desk</h3>${checks.map(c=>`<label><input type="checkbox"> ${c}</label>`).join('')}
    ${href ? `<p>Affiliate link · We may earn a commission on purchases.</p><a rel="sponsored nofollow" href="${href}">View related product ↗</a>` : ''}
    <p><a href="#top">All guides ↑</a></p></article>`
  }).join('')
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Desk Notes | 15 small workspace guides</title>
  <style>body{background:#f3f6f7;color:#163444;font:18px/1.6 system-ui;max-width:680px;margin:auto;padding:6vw}h1,h2{font:normal clamp(36px,7vw,68px)/1.07 Georgia;margin:18px 0}article{background:white;border-radius:22px;padding:6%;margin:36px 0}small{letter-spacing:.16em}a{color:#14587a}label,nav a{display:block;padding:9px 0}article:target{outline:2px solid #78acc7}</style>
  <header id="top"><small>DESK NOTES / VOL. 01</small><h1>Small desks, more room.</h1><p>15 practical guides. Start with what you already own.</p></header><nav>${guides.map(([title],i)=>`<a href="#guide-${i+1}">${i+1}. ${title}</a>`).join('')}</nav>${articles}</html>`
}
