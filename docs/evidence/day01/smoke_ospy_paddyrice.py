import json, math, time, sys
import numpy as np, pandas as pd
from aquacrop import AquaCropModel, Soil, Crop, InitialWaterContent, FieldMngt, IrrigationManagement
d=json.load(open(sys.argv[1]))['properties']['parameter']
idx=pd.to_datetime(list(d['T2M_MAX'].keys()),format='%Y%m%d')
tmax=np.array(list(d['T2M_MAX'].values()));tmin=np.array(list(d['T2M_MIN'].values()))
rs=np.array(list(d['ALLSKY_SFC_SW_DWN'].values()));rh=np.array(list(d['RH2M'].values()))
u2=np.array(list(d['WS2M'].values()));pr=np.array(list(d['PRECTOTCORR'].values()))
lat=11.48;z=10.0
def eto(tmax,tmin,rs,rh,u2,doy):
    tm=(tmax+tmin)/2
    es=(0.6108*np.exp(17.27*tmax/(tmax+237.3))+0.6108*np.exp(17.27*tmin/(tmin+237.3)))/2
    ea=es*rh/100  # approx: RH mean * es(mean of extremes)
    delta=4098*(0.6108*np.exp(17.27*tm/(tm+237.3)))/(tm+237.3)**2
    P=101.3*((293-0.0065*z)/293)**5.26; g=0.000665*P
    phi=math.radians(lat); dr=1+0.033*np.cos(2*np.pi*doy/365); dec=0.409*np.sin(2*np.pi*doy/365-1.39)
    ws=np.arccos(-np.tan(phi)*np.tan(dec)); ra=24*60/np.pi*0.0820*dr*(ws*np.sin(phi)*np.sin(dec)+np.cos(phi)*np.cos(dec)*np.sin(ws))
    rso=(0.75+2e-5*z)*ra; rns=0.77*rs
    rnl=4.903e-9*(((tmax+273.16)**4+(tmin+273.16)**4)/2)*(0.34-0.14*np.sqrt(ea))*(1.35*np.minimum(rs/rso,1)-0.35)
    rn=rns-rnl
    return (0.408*delta*rn+g*900/(tm+273)*u2*(es-ea))/(delta+g*(1+0.34*u2))
et0=eto(tmax,tmin,rs,rh,u2,idx.dayofyear.values)
print('ETo annual mm',round(et0.sum()),'mean',round(et0.mean(),2),'rain annual',round(pr.sum()))
w=pd.DataFrame({'MinTemp':tmin,'MaxTemp':tmax,'Precipitation':pr,'ReferenceET':et0,'Date':idx})
c=Crop('PaddyRice',planting_date='06/15')
print({k:getattr(c,k) for k in ['CGC','CDC','CCx','WP','HI0','Maturity','Flowering','Zmax','Zmin','PlantPop','Transplanted'] if hasattr(c,k)})
soil=Soil('Paddy')
iw=InitialWaterContent(value=['SAT'])
t=time.time()
m=AquaCropModel('2023/06/01','2023/11/30',w,soil,c,iw,field_management=FieldMngt(bunds=True,z_bund=0.15,mulches=False),irrigation_management=IrrigationManagement(irrigation_method=4,SMT=[100]*4,MaxIrr=30,MaxIrrSeason=2000))
m.run_model(till_termination=True)
print('run s',round(time.time()-t,2))
f=m.get_simulation_results(); print(f.T if hasattr(f,'T') else f)
# stepping API
m2=AquaCropModel('2023/06/01','2023/11/30',w,soil,Crop('PaddyRice',planting_date='06/15'),InitialWaterContent(value=['SAT']),field_management=FieldMngt(bunds=True,z_bund=0.15))
t=time.time(); m2._initialize(); n=0
while m2._model_is_finished is False if hasattr(m2,'_model_is_finished') else n<5:
    m2._perform_timestep(); n+=1
    if n>400: break
print('steps',n,'s',round(time.time()-t,2))
print(m2.get_crop_growth().tail(2).T if n else '')
