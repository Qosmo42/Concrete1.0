import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, BackHandler, KeyboardAvoidingView, Platform, ScrollView, StatusBar, View, Pressable, useColorScheme, useWindowDimensions } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFonts } from 'expo-font';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { NotoSansBengali_400Regular } from '@expo-google-fonts/noto-sans-bengali/400Regular';
import { NotoSansBengali_500Medium } from '@expo-google-fonts/noto-sans-bengali/500Medium';
import { NotoSansBengali_600SemiBold } from '@expo-google-fonts/noto-sans-bengali/600SemiBold';
import { NotoSansBengali_700Bold } from '@expo-google-fonts/noto-sans-bengali/700Bold';
import { demo } from '../shared/demo';
import { byId } from '../shared/ledger';
import { Accounts, Activity, Home, Insights, Settings, Upcoming } from './browse';
import { Account, Categories, Editor, Record } from './records';
import { Btn, Icon, NativeContext, Sheet, Txt, themes } from './ui';

const rootTabs = ['Home','Activity','Accounts','Insights'];
const editorNames = ['Editor','Instrument','Price','EMI','Adjustment'];
const titleMap = { Editor:'Add transaction',Instrument:'Add account',Price:'Update price',EMI:'Convert to EMI', Adjustment:'Adjust balance',
  Categories:'Manage categories', Entry:'Transaction details', Account:'Account details' };
const prefKey = 'money-manager-preferences';
const fontMap = { Inter_400:Inter_400Regular, Inter_500:Inter_500Medium, Inter_600:Inter_600SemiBold, Inter_700:Inter_700Bold,
  Bengali_400:NotoSansBengali_400Regular, Bengali_500:NotoSansBengali_500Medium, Bengali_600:NotoSansBengali_600SemiBold, Bengali_700:NotoSansBengali_700Bold };

function Navigation({ wide, active, tab, add }) {
  const {theme,width} = React.useContext(NativeContext);
  return <View style={{ flexDirection:wide ? 'column' : 'row', backgroundColor:theme.surface,
    borderTopWidth:wide ? 0 : 1,borderRightWidth:wide ? 1 : 0,borderColor:theme.divider,
    padding:wide ? 10 : 5,gap:4,width:wide ? width >= 1200 ? 224 : 80 : 'auto',minHeight:65,
    ...(wide ? {} : {borderWidth:1,borderRadius:22,marginHorizontal:10,marginBottom:5}) }}>
    {wide && <Btn primary icon="plus" label="Add transaction" onPress={add}>{width >= 1200 ? 'Add' : undefined}</Btn>}
    {rootTabs.map((name,index) => <React.Fragment key={name}>
      {!wide && index === 2 && <View style={{flex:1,alignItems:'center',justifyContent:'center'}}><Btn primary icon="plus" label="Add transaction" onPress={add}/></View>}
      <Pressable accessibilityRole="tab" accessibilityState={{ selected:active === name }} onPress={() => tab(name)}
        style={{ flex:wide ? undefined : 1, minHeight:53,borderRadius:10,alignItems:'center',
          flexDirection:width >= 1200 ? 'row' : 'column',justifyContent:width >= 1200 ? 'flex-start' : 'center',gap:4,
          paddingHorizontal:width >= 1200 ? 12 : 1,backgroundColor:active === name ? theme.selected : theme.surface }}>
        <Icon name={name} color={active === name ? theme.accent : theme.secondary}/><Txt weight={600} size={11} color={active === name ? theme.accent : theme.secondary}>{name}</Txt>
      </Pressable>
    </React.Fragment>)}
  </View>;
}

function Manager() {
  const { width } = useWindowDimensions();
  const scheme = useColorScheme();
  const [fonts,fontError] = useFonts(fontMap);
  const [prefs,setPrefs] = useState({theme:'system',hidden:false}),[ready,setReady] = useState(false);
  const [state,setState] = useState(demo);
  const [routes,setRoutes] = useState([{name:'Home',key:0}]);
  const [activity,setActivity] = useState({search:'',period:demo.today.slice(0,7),filter:{from:'',to:'',account:'',category:'',type:''}});
  const [discard,setDiscard] = useState(false),[toast,setToast] = useState('');
  const dark = prefs.theme === 'system' ? scheme === 'dark' : prefs.theme === 'dark';
  const theme = themes[dark ? 'dark' : 'light'];
  const route = routes.at(-1);
  const dirty = useRef(false), serial = useRef(0), positions = useRef({}), toastTimer = useRef();
  const screenMemory = useRef(new Map()).current;
  const setDirty = useCallback(value => {dirty.current = value;},[]);
  const editing = editorNames.includes(route.name);
  const root = rootTabs.includes(route.name) && !route.group && !route.filter && !route.view && !route.ad;
  const wide = width >= 960;
  const title = route.name === 'Account' ? byId(state.accounts,route.id)?.name || 'Account details' :
    route.name === 'Editor' && route.id ? 'Edit entry' : route.name === 'Instrument' && route.id ? 'Edit account' :
    route.group || titleMap[route.name] || route.name;

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(prefKey).then(text => {
      if (!mounted || !text) return;
      const saved = JSON.parse(text);
      setPrefs({ theme:['dark','light'].includes(saved.theme) ? saved.theme : 'system',hidden:saved.hidden === true });
    }).catch(() => {}).finally(() => { if(mounted) setReady(true); });
    return () => {mounted = false;};
  },[]);
  useEffect(() => { if (ready) AsyncStorage.setItem(prefKey,JSON.stringify(prefs)).catch(() => {}); },[prefs,ready]);

  const finishBack = useCallback(() => {
    dirty.current = false;
    setDiscard(false);
    setRoutes(previous => previous.length > 1 ? previous.slice(0,-1) : previous[0].name === 'Home' ? previous : [{name:'Home',key:++serial.current}]);
  },[]);
  const back = useCallback(() => {
    if (dirty.current) setDiscard(true); else finishBack();
  },[finishBack]);
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress',() => {
      if (routes.length === 1 && route.name === 'Home') return false;
      back();return true;
    });
    return () => subscription.remove();
  },[back,route.name,routes.length]);

  const open = next => setRoutes(previous => [...previous,{...next,key:++serial.current}]);
  const replace = next => setRoutes(previous => {
    if (next.name === 'Account' && previous.at(-2)?.name === 'Account' && previous.at(-2)?.id === next.id) {
      return [...previous.slice(0,-2),{...previous.at(-2),...next}];
    }
    return [...previous.slice(0,-1),{...next,key:++serial.current}];
  });
  const tab = name => {
    if (route.name === name && routes.length === 1) return;
    setRoutes([{ name,key:++serial.current }]);
  };
  const notify = text => {
    setToast(text); AccessibilityInfo.announceForAccessibility(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''),3200);
  };
  const scrollTo = positions.current[route.key] || 0;
  const saveScroll = value => {positions.current[route.key] = value;};
  const identity = { state,setState,prefs,setPrefs,theme,dark,fonts,width,activity,setActivity,open,replace,back,notify,setDirty,scrollTo,saveScroll,screenMemory,screenKey:route.key };
  const Component = editing ? Editor : {Home,Activity,Accounts,Insights,Settings,Upcoming,Account,Categories,Entry:Record}[route.name] || Home;
  if (!ready || !fonts && !fontError) return <View style={{flex:1,backgroundColor:theme.canvas}}/>;
  const horizontal = width < 360 ? 12 : width < 600 ? 16 : 24;
  const content = <Component key={route.key} route={route}/>;
  return <NativeContext.Provider value={identity}>
    <SafeAreaView style={{flex:1,backgroundColor:theme.canvas}}>
      <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} backgroundColor={theme.canvas}/>
      <KeyboardAvoidingView style={{flex:1,flexDirection:wide ? 'row' : 'column'}} behavior={editing ? Platform.OS === 'ios' ? 'padding' : 'height' : undefined}>
        {wide && !editing && <Navigation wide active={route.name} tab={tab} add={() => open({name:'Editor'})}/>}
        <View style={{flex:1,minWidth:0}}>
          <View style={{flexDirection:'row',gap:10,alignItems:'center',minHeight:63,paddingHorizontal:horizontal,
            backgroundColor:theme.surface,borderBottomWidth:1,borderColor:theme.divider}}>
            {!root && <Btn icon="back" label={editing ? 'Cancel' : 'Back'} onPress={back}/>}
            <Txt accessibilityRole="header" weight={700} size={route.name === 'Home' ? 26 : 22} style={{flex:1}}>{title}</Txt>
            {root && <><Btn icon={prefs.hidden ? 'hide' : 'show'} label={prefs.hidden ? 'Reveal amounts' : 'Hide amounts'}
              onPress={() => setPrefs({...prefs,hidden:!prefs.hidden})}/>
              <Btn icon="settings" label="Settings" onPress={() => open({name:'Settings'})}/></>}
          </View>
          {editing ? <View style={{flex:1,width:'100%',maxWidth:480,alignSelf:'center',paddingHorizontal:horizontal}}>{content}</View> : route.name === 'Activity' ? <View style={{flex:1,width:'100%',maxWidth:850,alignSelf:'center',paddingHorizontal:horizontal,paddingTop:12}}>{content}</View> :
            <ScrollView key={route.key} keyboardShouldPersistTaps="handled" contentOffset={{x:0,y:scrollTo}}
              onScroll={event => saveScroll(event.nativeEvent.contentOffset.y)} scrollEventThrottle={32}
              contentContainerStyle={{width:'100%',maxWidth:editing ? 480 : 1120,alignSelf:'center',paddingHorizontal:horizontal,
                paddingTop:14,paddingBottom:24,gap:14}}>{content}</ScrollView>}
        </View>
        {!wide && root && <Navigation active={route.name} tab={tab} add={() => open({name:'Editor'})}/>}
      </KeyboardAvoidingView>
      {!!toast && <View style={{position:'absolute',bottom:root ? 75 : 16,alignSelf:'center',backgroundColor:theme.ink,borderRadius:10,padding:9}}>
        <Txt color={theme.surface} weight={600} accessibilityLiveRegion="polite">{toast}</Txt></View>}
      {discard && <Sheet title="Discard changes?" close={() => setDiscard(false)}><Txt>Your draft has unsaved changes.</Txt>
        <Btn onPress={() => setDiscard(false)}>Keep editing</Btn><Btn primary onPress={finishBack}>Discard changes</Btn></Sheet>}
    </SafeAreaView>
  </NativeContext.Provider>;
}
export default function App() { return <SafeAreaProvider><Manager/></SafeAreaProvider>; }

