
import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';

import Main from './pages/Main';
import Repositorio from './pages/Main/Repositorio';
import { Form } from 'react-router-dom';

export default function MainRoutes(){
    return(
        <BrowserRouter>
            <Routes>
                <Route exact path="/" element={<Main />} />
                <Route exact path="/Main/repositorio" element={<Repositorio />} />
            </Routes>
        </BrowserRouter>
    );
}