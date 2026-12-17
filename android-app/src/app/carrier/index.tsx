import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { getUserProfile } from '../../auth/getProfile';

export default function CarrierScreen() {
 const router = useRouter();
 const [checking, setChecking] = useState(true);

 useEffect(() => {
  let active = true;
  (async () => {
   try {
    const { data: { user } } = await supabase.auth.getUser();
    if (user === null) {
     router.replace('/' as never);
     return;
    }
    const profile = await getUserProfile(user.id);
    if (profile.role !== 'carrier') {
     await supabase.auth.signOut();
     router.replace('/' as never);
     return;
    }
   } catch {
    await supabase.auth.signOut();
    router.replace('/' as never);
   } finally {
    if (active) setChecking(false);
   }
  })();
  return () => { active = false; };
 }, []);

 if (checking) return <View style={s.container}><ActivityIndicator size='large' color='#D9A441' /></View>;

 return <View style={s.container}>
  <Text style={s.title}>LUNARIS GROUP</Text>
  <Text style={s.subtitle}>TAŞIYICI FİRMA PANELİ</Text>
  <Text style={s.info}>Yük teklifleri, araçlar, sürücüler ve operasyonlar</Text>
 </View>;
}

const s = StyleSheet.create({
 container:{flex:1,backgroundColor:'#F3F6FA',alignItems:'center',justifyContent:'center',padding:24},
 title:{fontSize:27,fontWeight:'900',color:'#10243E'},
 subtitle:{fontSize:16,fontWeight:'800',color:'#D9A441',marginTop:12},
 info:{fontSize:15,color:'#68768A',marginTop:24,textAlign:'center'}
});
