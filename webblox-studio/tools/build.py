import os,re
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));S=R+'/src/'
rd=lambda n:open(S+n,encoding='utf8').read()
order=['importer','luau','luaulib','rbxtypes','rbxinstance','rbxservices','physics','renderer','mapper','diag','input','game','gui','app']
js='\n;\n'.join(rd(n+'.js') for n in order)
html=rd('app.html')
safe=lambda s:s.replace('</script','<\\/script')
imp=rd('importer.js')
# o importador no Worker precisa ser autossuficiente: já é (sem dependências)
out=html.replace('/*CSS*/',rd('app.css')).replace('/*IMPORTER*/',safe(imp)).replace('/*JS*/',safe(js))
os.makedirs(R+'/dist',exist_ok=True);open(R+'/dist/index.html','w',encoding='utf8').write(out);print(len(out)//1024,'KB')
