import bcrypt from 'bcryptjs';
import postgres from 'postgres';
import {createInterface} from 'node:readline/promises';
import {stdin,stdout} from 'node:process';

if(!process.env.DATABASE_URL){
  console.error('DATABASE_URL is required in .env.local.');
  process.exit(1);
}
const email=(process.argv[2]||'').trim().toLowerCase();
const name=(process.argv[3]||'').trim();
if(!email.includes('@')||name.length<2){
  console.error('Usage: npm run admin:create -- admin@example.com \"Forum administrator\"');
  process.exit(1);
}
const prompt=createInterface({input:stdin,output:stdout});
prompt._writeToOutput=()=>{};
let password='';
while(password.length<10||password.length>128||Buffer.byteLength(password,'utf8')>72){
  stdout.write('Type a password with at least 10 characters and no more than 72 UTF-8 bytes. Input is hidden.\nPassword: ');
  password=await prompt.question('');
  if(password.length<10||password.length>128||Buffer.byteLength(password,'utf8')>72){
    stdout.write('\nPassword must have at least 10 characters and no more than 72 UTF-8 bytes. Try again.\n');
  }
}
prompt.close();
stdout.write('\n');
const sql=postgres(process.env.DATABASE_URL,{ssl:'require',max:1,connect_timeout:15});
try{
  const hash=await bcrypt.hash(password,12);
  const [created]=await sql.begin(async tx=>{
    const [user]=await tx`
      INSERT INTO amayo_users(email,password_hash,full_name,role)
      VALUES(${email},${hash},${name},'ADMIN')
      RETURNING id,email
    `;
    await tx`
      INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,new_data)
      VALUES(${user.id},'ADMIN_ACCOUNT_CREATED','user',${user.id},${JSON.stringify({email})}::jsonb)
    `;
    return [user];
  });
  console.log(`Administrator created: ${created.email}`);
}catch(error){
  if(error?.code==='23505')console.error('That email already has an account; no role was changed.');
  else{console.error('Could not create administrator.',error);process.exitCode=1;}
}finally{
  await sql.end();
}
