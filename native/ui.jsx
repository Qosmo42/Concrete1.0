import React, { createContext, useContext, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Banknote, Check, LockKeyhole, ArrowDownLeft, ArrowLeft, ArrowRightLeft, ArrowUpRight, BriefcaseBusiness, Coffee, ShoppingBag, ShoppingBasket, CarFront, Zap, CalendarDays, ChartNoAxesCombined, ChevronDown, ChevronRight, CreditCard, Eye, EyeOff, HandCoins, House, Landmark, List, PiggyBank, Plus, ReceiptText, Settings, Wallet, X } from 'lucide-react-native';
import { money } from '../shared/money';
import { amountUnit, isTypePicker, optionPresentation } from '../shared/editor-presentation';

export const themes = {
  light: { canvas:'#F8F6FC', surface:'#FFFFFF', tint:'#F2EDFD', ink:'#211E32', secondary:'#625F75', divider:'#E5E2EE', outline:'#837E97', accent:'#6334C4', on:'#FFFFFF', selected:'#ECE6FF', positive:'#10705B', danger:'#B32948', comparison:'#286689',
    peach:{fill:'#FFF0E6',edge:'#F2DAC9',tile:'#FAE0CD',ink:'#733A22'}, mint:{fill:'#E9F7EF',edge:'#CEE9DA',tile:'#D6EEE3',ink:'#205C4C'}, blue:{tile:'#E6E9FC',ink:'#3E4591'} },
  dark: { canvas:'#12111B', surface:'#1C1B29', tint:'#28243B', ink:'#F5F3FC', secondary:'#BFBAD1', divider:'#373447', outline:'#918BA8', accent:'#BFA8FF', on:'#201533', selected:'#382F55', positive:'#62D7B8', danger:'#FF91A6', comparison:'#80C9EB',
    peach:{fill:'#31231F',edge:'#62453C',tile:'#51362B',ink:'#FFD0B5'}, mint:{fill:'#1B2E2B',edge:'#35534C',tile:'#26443C',ink:'#B0EDD8'}, blue:{tile:'#303452',ink:'#C8CFFF'} },
};
export const NativeContext = createContext(null);
export const useApp = () => useContext(NativeContext);
export function useRemembered(field, initial) {
  const { screenMemory, screenKey } = useApp();
  const key = screenKey + ':' + field;
  const [value, setValue] = useState(() => screenMemory.has(key) ? screenMemory.get(key) : initial);
  const set = next => { screenMemory.set(key, next); setValue(next); };
  return [value, set];
}
const icons = { Home:House, Activity:List, Accounts:Wallet, Insights:ChartNoAxesCombined, Savings:PiggyBank, Loans:HandCoins,
  Cards:CreditCard, 'Cash & banks':Landmark, Investments:ChartNoAxesCombined, plus:Plus, back:ArrowLeft, next:ChevronRight,
  down:ChevronDown, hide:EyeOff, show:Eye, settings:Settings, close:X, upcoming:CalendarDays, entry:ReceiptText,
  upRight:ArrowUpRight, downLeft:ArrowDownLeft, basket:ShoppingBasket, coffee:Coffee, briefcase:BriefcaseBusiness,
  bag:ShoppingBag, car:CarFront, bolt:Zap, transfer:ArrowRightLeft, wallet:Wallet, bank:Landmark, card:CreditCard,
  savings:PiggyBank, loans:HandCoins, chart:ChartNoAxesCombined, receipt:ReceiptText, cash:Banknote, lock:LockKeyhole, calendar:CalendarDays, check:Check };

export function Icon({ name, color, size = 21 }) {
  const { theme } = useApp();
  const Component = icons[name] || ReceiptText;
  return <Component accessible={false} color={color || theme.accent} size={size} strokeWidth={1.7}/>;
}
export function Txt({ children, size = 14, weight = 400, color, style, ...rest }) {
  const { theme, fonts } = useApp();
  const latin = fonts ? 'Inter_' + weight : undefined;
  const fontFamily = fonts && typeof children === 'string' && /[\u0980-\u09ff]/.test(children) ? 'Bengali_' + weight : latin;
  return <Text {...rest} style={[{ color: color || theme.ink, fontSize:size, fontFamily,
    fontWeight: fontFamily ? undefined : String(weight), lineHeight: Math.round(size * 1.42) }, style]}>{children}</Text>;
}
export function Amount({ value, signed = false, size = 16, color }) {
  const { prefs } = useApp();
  return <Txt size={size} weight={700} color={color} accessibilityLabel={prefs.hidden ? 'Amount hidden' : undefined}
    style={{ fontVariant:['tabular-nums'], flexShrink:1 }}>{money(value, { hidden:prefs.hidden, signed })}</Txt>;
}
export function Btn({ children, onPress, primary, icon, disabled, label }) {
  const { theme } = useApp();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled:!!disabled }}
    disabled={disabled} onPress={onPress} style={({ pressed }) => ({ minHeight:48, minWidth:48, borderRadius:10, paddingHorizontal:children ? 12 : 4,
      borderWidth:1, borderColor:primary ? theme.accent : theme.divider, backgroundColor:primary ? theme.accent : pressed ? theme.tint : theme.surface,
      alignItems:'center', justifyContent:'center', flexDirection:'row', gap:7, opacity:disabled ? .6 : 1 })}>
    {icon && <Icon name={icon} size={19} color={primary ? theme.on : theme.accent}/>}
    {children && <Txt weight={600} color={primary ? theme.on : theme.ink} style={{ flexShrink:1 }}>{children}</Txt>}
  </Pressable>;
}
export function Panel({ children, tint = false, style }) {
  const { theme } = useApp();
  return <View style={[{ backgroundColor:tint ? theme.tint : theme.surface, borderWidth:1, borderColor:theme.divider, borderRadius:tint ? 19 : 17 }, style]}>{children}</View>;
}
export function Section({ title, children, action, onPress }) {
  return <View style={{ gap:6 }}>
    <View style={{ flexDirection:'row', justifyContent:'space-between', alignItems:'center', minHeight:32, gap:8 }}>
      <Txt accessibilityRole="header" weight={600} size={16}>{title}</Txt>
      {action && <Btn onPress={onPress}>{action}</Btn>}
    </View>
    {children}
  </View>;
}
export function Row({ title, sub, value, signed, status, positive, icon, onPress, last }) {
  const { theme } = useApp();
  const tone = ['basket','coffee','bolt','Cards'].includes(icon) ? theme.peach :
    ['briefcase','Savings','Loans','downLeft'].includes(icon) ? theme.mint :
    ['transfer','car','Cash & banks'].includes(icon) ? theme.blue : {tile:theme.tint,ink:theme.accent};
  const content = <>
    {icon && <View style={{ width:35, height:35, borderRadius:10, alignItems:'center', justifyContent:'center', backgroundColor:tone.tile }}><Icon name={icon} size={18} color={tone.ink}/></View>}
    <View style={{ flex:1, minWidth:0 }}><Txt weight={600}>{title}</Txt>{!!sub && <Txt color={theme.secondary} size={13}>{sub}</Txt>}</View>
    {(value !== undefined || status) && <View style={{ alignItems:'flex-end', maxWidth:'50%' }}>
      {value !== undefined && <Amount size={14} value={value} signed={signed} color={positive ? theme.positive : undefined}/>}
      {!!status && <Txt color={status === 'Overdue' || status === 'Reversed' ? theme.danger : theme.secondary} size={12}>{status}</Txt>}
    </View>}
    {onPress && <Icon name="next" color={theme.secondary} size={15}/>}
  </>;
  const style = { minHeight:56, paddingVertical:8, paddingHorizontal:10, flexDirection:'row', alignItems:'center',
    gap:8, borderBottomWidth:last ? 0 : 1, borderColor:theme.divider };
  return onPress ? <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [style, pressed && { backgroundColor:theme.tint }]}>{content}</Pressable>
    : <View style={style}>{content}</View>;
}
export function Empty({ title, detail, action, onPress }) {
  const { theme } = useApp();
  return <Panel style={{ padding:16, gap:8, alignItems:'center' }}><Txt weight={600}>{title}</Txt>
    {!!detail && <Txt color={theme.secondary} style={{ textAlign:'center' }}>{detail}</Txt>}{action && <Btn onPress={onPress}>{action}</Btn>}</Panel>;
}
export function Hero({ label, value, note, icon }) {
  const { theme } = useApp();
  return <Panel tint style={{ padding:16, gap:3 }}><View style={{ flexDirection:'row', gap:7, alignItems:'center' }}>
    {icon && <Icon name={icon} size={18}/>}<Txt color={theme.secondary} weight={600}>{label}</Txt></View>
    <Amount value={value} size={32}/>{note && <Txt size={13} color={theme.secondary}>{note}</Txt>}</Panel>;
}
export function Segments({ values, selected, change }) {
  const { theme } = useApp();
  return <Panel style={{ flexDirection:'row', flexWrap:'wrap', gap:4, padding:3, alignSelf:'flex-start' }}>
    {values.map(item => { const [value, label] = Array.isArray(item) ? item : [item, item]; return <Pressable key={value} accessibilityRole="button"
      accessibilityState={{ selected:selected === value }} onPress={() => change(value)} style={{ minHeight:48, justifyContent:'center', paddingHorizontal:10,
        backgroundColor:selected === value ? theme.selected : theme.surface, borderRadius:8 }}>
      <Txt size={13} weight={600} color={selected === value ? theme.accent : theme.secondary}>{label}</Txt></Pressable>; })}
  </Panel>;
}
export function Sheet({ title, children, close }) {
  const { theme } = useApp();
  return <Modal visible transparent animationType="none" onRequestClose={close}>
    <View style={{ flex:1, justifyContent:'flex-end', backgroundColor:'#100c226e' }}>
      <Pressable accessibilityLabel="Dismiss sheet" accessibilityRole="button" style={{ flex:1 }} onPress={close}/>
      <View accessibilityViewIsModal style={{ maxHeight:'78%', padding:16, borderTopLeftRadius:18, borderTopRightRadius:18, backgroundColor:theme.surface }}>
        <View style={{ flexDirection:'row', alignItems:'center', justifyContent:'space-between', marginBottom:8, gap:12 }}>
          <Txt size={18} weight={700} accessibilityRole="header">{title}</Txt><Btn icon="close" label="Close" onPress={close}/>
        </View><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap:10, paddingBottom:16 }}>{children}</ScrollView>
      </View>
    </View>
  </Modal>;
}
export function Input({ label, value, onChange, amount, number, multiline, placeholder, unit, large }) {
  const { theme, dark } = useApp();
  const [focus, setFocus] = useState(false);
  return <View style={{gap:5}}>
    <Txt weight={600} size={13}>{label}</Txt>
    <View style={{flexDirection:'row',alignItems:'center',minHeight:large ? 62 : 48,borderWidth:focus ? 2 : 1,
      borderColor:focus ? theme.accent : theme.outline,backgroundColor:focus || large ? theme.surface : theme.canvas,borderRadius:12}}>
      {unit && <View accessible={false} style={{marginLeft:8,width:large ? 35 : 28,height:large ? 35 : 28,borderRadius:8,
        backgroundColor:theme.selected,alignItems:'center',justifyContent:'center'}}><Txt size={large ? 21 : 16} weight={600} color={theme.accent}>{unit}</Txt></View>}
      <TextInput accessibilityLabel={label} value={String(value ?? '')} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
        onChangeText={onChange} placeholder={placeholder} placeholderTextColor={theme.secondary} keyboardAppearance={dark ? 'dark' : 'light'}
        keyboardType={amount ? 'decimal-pad' : number ? 'number-pad' : 'default'} multiline={multiline}
        autoCapitalize={amount || number ? 'none' : 'sentences'} style={{flex:1,minHeight:multiline ? 66 : large ? 58 : 45,color:theme.ink,
          paddingHorizontal:12,paddingVertical:9,fontSize:large ? 28 : 16,fontWeight:large ? '700' : '400',textAlignVertical:'center'}}/>
    </View>
  </View>;
}
export function Field({ meta, value, change, categoryAction, large }) {
  const {theme} = useApp();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  if (!meta.options) return <Input label={meta.label + (meta.input === 'date' ? ' · YYYY-MM-DD' : '')} value={value} onChange={change}
    amount={meta.input === 'amount'} number={meta.input === 'number'} multiline={meta.input === 'textarea'}
    placeholder={meta.input === 'amount' ? '0.00' : undefined} unit={amountUnit(meta)} large={large && meta.input === 'amount'}/>;
  if (isTypePicker(meta.key)) return <View style={{gap:6}}>
    <Txt weight={600}>{meta.label}</Txt>
    <View accessibilityRole="radiogroup" accessibilityLabel={meta.label} style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>
      {meta.options.map(option => {
        const [icon, color] = optionPresentation(option.value);
        const tone = theme[color] || {tile:theme.selected,ink:theme.accent};
        const checked = value === option.value;
        return <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{checked}}
          onPress={() => change(option.value)} style={{width:'31.7%',flexGrow:1,minHeight:65,padding:7,gap:4,borderWidth:1,borderRadius:12,
            borderColor:checked ? theme.accent : theme.divider,backgroundColor:checked ? theme.tint : theme.surface}}>
          <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}>
            <View style={{width:24,height:24,borderRadius:8,backgroundColor:tone.tile,alignItems:'center',justifyContent:'center'}}>
              <Icon name={icon} size={15} color={tone.ink}/>
            </View>
            {checked && <Icon name="check" size={14}/>}
          </View>
          <Txt size={12} weight={600}>{option.label}</Txt>
        </Pressable>;
      })}
    </View>
  </View>;
  return <View style={{ gap:4 }}>
    <View style={{ flexDirection:'row', justifyContent:'space-between', alignItems:'center', gap:8 }}>
      <Txt weight={600}>{meta.label}</Txt>{meta.input === 'category' && <Btn onPress={categoryAction}>New category</Btn>}
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel={meta.label + ': ' + (meta.options.find(x => x.value === value)?.label || 'Choose')}
      onPress={() => setOpen(true)} style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,minHeight:48,
        paddingHorizontal:12,borderWidth:1,borderColor:theme.outline,borderRadius:12,backgroundColor:theme.canvas}}>
      <Txt weight={500} style={{flexShrink:1}}>{meta.options.find(x => x.value === value)?.label || 'Choose…'}</Txt>
      <Icon name="down" size={16} color={theme.secondary}/>
    </Pressable>
    {open && <Sheet title={meta.label} close={() => { setOpen(false); setSearch(''); }}>
      {meta.options.length > 8 && <Input label="Search options" value={search} onChange={setSearch}/>}
      {meta.options.filter(item => item.label.toLowerCase().includes(search.toLowerCase())).map(item =>
        <Row key={item.value} title={item.label} status={item.value === value ? 'Selected' : undefined}
          onPress={() => { change(item.value); setOpen(false); setSearch(''); }}/>)}
    </Sheet>}
  </View>;
}

