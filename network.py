"""Two hidden layers with Adam. Export only arrays for NumPy inference."""
import numpy as np
import torch
from torch import nn


def predict(weights,x):
    z = (x-weights['mean'])/weights['std']
    for i in range(3):
        z = z @ weights[f'w{i}'].T + weights[f'b{i}']
        if i < 2:
            z = np.maximum(0,z)
    return z/100


def fit(x,y,v,w,out,kind):
    torch.set_num_threads(1)
    torch.manual_seed(42)
    mean,std=x.mean(0),x.std(0)
    X=torch.tensor((x-mean)/std,dtype=torch.float32)
    Y=torch.tensor(100*y,dtype=torch.float32)
    V=torch.tensor((v-mean)/std,dtype=torch.float32)
    model=nn.Sequential(nn.Linear(x.shape[1],64),nn.ReLU(),
                        nn.Linear(64,64),nn.ReLU(),nn.Linear(64,2))
    optimizer=torch.optim.Adam(model.parameters(),lr=.003)
    history=[]
    best=float('inf')
    for epoch in range(1,81):
        for idx in torch.randperm(len(X)).split(256):
            optimizer.zero_grad()
            loss=(model(X[idx])-Y[idx]).square().mean()
            loss.backward()
            optimizer.step()
        with torch.no_grad():
            val=np.linalg.norm(model(V).numpy()-100*w,axis=1).mean()
            train=(model(X)-Y).norm(dim=1).mean().item()
            history.append((epoch,train,val))
            if val < best:
                best=val
                weights=dict(mean=mean,std=std)
                for i,layer in enumerate(model[::2]):
                    weights[f'w{i}']=layer.weight.numpy().copy()
                    weights[f'b{i}']=layer.bias.numpy().copy()
                reference=model(V).numpy().copy()/100
    np.testing.assert_allclose(predict(weights,v),reference,atol=1e-6)
    np.savez(out/f'{kind}.npz',**weights)
    np.savetxt(out/f'{kind}.csv',history,delimiter=',',header='epoch,train_cm,val_cm',comments='')
    return lambda batch:predict(weights,batch)


if __name__=='__main__':
    # Same chain rule in a one-neuron example: x=2, w=3, b=1, target=5.
    w=torch.tensor(3.,dtype=torch.float64,requires_grad=True)
    loss=lambda a: (torch.relu(2*a+1)-5)**2
    loss(w).backward()
    eps=1e-5
    slope=(loss(w+eps)-loss(w-eps))/(2*eps)
    print('manual 8, autograd',w.grad.item(),'finite difference',slope.item())
    assert abs(w.grad.item()-8)<1e-8 and abs(slope.item()-8)<1e-7

