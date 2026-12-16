import postgres from 'postgres';

let client:ReturnType<typeof postgres>|undefined;

export function db(){
  const url=process.env.DATABASE_URL;
  if(!url)throw new Error('DATABASE_URL is not configured for the Amayo project.');
  client??=postgres(url,{ssl:'require',max:5,idle_timeout:30,connect_timeout:10});
  return client;
}
