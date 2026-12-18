# song data for the generic player: python3 gen_data.py score.json out.json
import json,sys
def f(x):
    if isinstance(x,str): return '"'+x+'"'
    if isinstance(x,list): return '['+','.join(f(y) for y in x)+']'
    s=('%.6g'%x); return s
S=json.load(open(sys.argv[1]));C=len(S);T=len(S[0])
runs=[[449,4,918.75,0],[48,4,927.51,8.11],[15,4,1252.83,0],[3772,3,903.69,0]]
waves=[[30,32,-75,0,-10,32,85,0,30],                 # v1.1 voice 0/3/4 skewed saw
       [6,10,28,12,37,12,29,12,3,10,-32,8,-69,0,6],    # v1.1 voice 1 offset parabola
       [0,16,-100,32,100,16,0]]                       # v1.1 voice 2 triangle
voices=[0,.4,1,.4,2,.4,0,5,0,34]
drums="394876925939404521016950361306593685130639008"
d=[[C,T],runs,[.006036,.25,.22,919],waves,voices,drums]
data=f(d); json.dump(dict(S=S,data=data),open(sys.argv[2],'w')); print(len(data),data)
