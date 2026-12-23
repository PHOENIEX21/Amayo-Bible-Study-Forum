type DateTimeParts={year:number;month:number;day:number;hour:number;minute:number;second:number};

function partsAt(instant:number,timeZone:string):DateTimeParts{
  const parts=new Intl.DateTimeFormat('en-GB',{
    timeZone,year:'numeric',month:'2-digit',day:'2-digit',
    hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'
  }).formatToParts(new Date(instant));
  const values=Object.fromEntries(parts.map(part=>[part.type,part.value]));
  return {
    year:Number(values.year),month:Number(values.month),day:Number(values.day),
    hour:Number(values.hour),minute:Number(values.minute),second:Number(values.second)
  };
}

function stamp(parts:DateTimeParts){
  return Date.UTC(parts.year,parts.month-1,parts.day,parts.hour,parts.minute,parts.second);
}

function sameParts(left:DateTimeParts,right:DateTimeParts){
  return left.year===right.year&&left.month===right.month&&left.day===right.day&&
    left.hour===right.hour&&left.minute===right.minute&&left.second===right.second;
}

export function forumTimeToIso(value:string,timeZone:string){
  const match=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if(!match)throw new Error('Enter a valid date and time.');
  const desired:DateTimeParts={
    year:Number(match[1]),month:Number(match[2]),day:Number(match[3]),
    hour:Number(match[4]),minute:Number(match[5]),second:Number(match[6]||0)
  };
  let instant=stamp(desired);
  for(let attempt=0;attempt<5;attempt++){
    const observed=partsAt(instant,timeZone);
    const adjustment=stamp(desired)-stamp(observed);
    if(adjustment===0)break;
    instant+=adjustment;
  }
  if(!sameParts(partsAt(instant,timeZone),desired)){
    throw new Error('That local time does not exist in the selected Forum timezone.');
  }
  return new Date(instant).toISOString();
}

export function isoToForumTime(value:Date|string|null,timeZone:string){
  if(!value)return '';
  const parts=partsAt(new Date(value).getTime(),timeZone);
  return `${String(parts.year).padStart(4,'0')}-${String(parts.month).padStart(2,'0')}-${String(parts.day).padStart(2,'0')}T${String(parts.hour).padStart(2,'0')}:${String(parts.minute).padStart(2,'0')}`;
}

export function isTimeZone(value:string){
  try{
    new Intl.DateTimeFormat('en-US',{timeZone:value});
    return true;
  }catch{
    return false;
  }
}

export function forumDayLabel(value:Date|string,timeZone:string){
  const instant=new Date(value);
  const dateKey=new Intl.DateTimeFormat('en-CA',{
    timeZone,year:'numeric',month:'2-digit',day:'2-digit'
  }).format(instant);
  const todayKey=new Intl.DateTimeFormat('en-CA',{
    timeZone,year:'numeric',month:'2-digit',day:'2-digit'
  }).format(new Date());
  const formatted=new Intl.DateTimeFormat('en-NG',{
    dateStyle:'long',timeZone
  }).format(instant);
  return dateKey===todayKey?`Today · ${formatted}`:formatted;
}
