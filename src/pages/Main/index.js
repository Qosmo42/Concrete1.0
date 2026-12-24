
import React, {useState,useCallback, useEffect} from "react";
import {FaGithub, FaPlus, FaSpinner, FaBars, FaTrash} from "react-icons/fa";
import {Container, Form, SubmitButton, List, DeleteButton} from "./styles";
import api from "../../Services/Api";


export default function Main(){

    const [newRepo, setNewRepo] = useState('');

     const [repositorios, setrepositorios] = useState(() => {
    const repoStorage = localStorage.getItem('repos');
    return repoStorage ? JSON.parse(repoStorage) : [];
  });

     const [loanding, setloanding] = useState(false)

     const [alert, setAlert] = useState(null);

    
  // Salvar alterações: roda quando a lista muda
  useEffect(() => {
    // vírgula entre 'repos' e JSON
    localStorage.setItem('repos', JSON.stringify(repositorios));
  }, [repositorios]);
   
      
  const handleSubmit = useCallback((e) => {
    e.preventDefault();

    async function submit(){
        setloanding(true);
        setAlert(null)
        try{

          if(newRepo === ''){
            throw new Error('Você precisar um repositorio');
            }

          const hasRepo = repositorios.find(repo => repo.name === newRepo);

          if(hasRepo){
            throw new Error ('Repositorio Duplicado');
          }

            console.log('Aguardando a resposta...');

     const response = await api.get(`repos/${newRepo}`);

      const data = { name: response.data.full_name };

      console.log('Chegou:', data);

      setrepositorios([...repositorios, data]); 
       setNewRepo(''); 

        }catch(error){
          setAlert(true)
            console.log(error);
        }finally{
             setloanding(false);
        }
      
    }

    submit(); 

  }, [newRepo, repositorios]); 

   function handleinputChange(e){
    setNewRepo(e.target.value);
    setAlert(null);
  }

    const handleDelete = useCallback((repo)=> {
        const find = repositorios.filter(r => r.name !== repo);
        setrepositorios(find);
      }, ['repositorios']);
    

    return(
        <Container>
            <FaGithub size={48} />
            <h1>Meus repositorios
            </h1>

            <Form onSubmit={handleSubmit} error={alert}>
                <input 
                type="text"
                 placeholder="Adicionar repositorios" 
                 value={newRepo}
                 onChange={handleinputChange}
                 />

                <SubmitButton loading={loanding ? 1 : 0}>
                    {
                    loanding ? (
                        <FaSpinner color="#fff" size={14}/>) : (
                
                    <FaPlus color="#fff" size={14} />
                    )}
                </SubmitButton>
                
            </Form>
        
               <List>
          {repositorios.map(repo => (
            <li key={repo.name}>
              <span>
                {/* botão de excluir (ainda sem ação) */}
                <DeleteButton onClick={() => handleDelete(repo.name) }>
                  <FaTrash size={14} />
                </DeleteButton>
                {repo.name}
              </span>
              <a href="#">
                <FaBars size={20} />
              </a>
            </li>
          ))}
        </List>
        </Container>
    );
}