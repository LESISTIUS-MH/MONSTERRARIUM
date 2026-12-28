/* Where the main monster sleeps in each tank, drawn by the user on 26 December: [x, z, way the head points].
   land = monsters of land and sky (yellow circles), water = monsters that live under water only (red circles).
   Two more numbers: the middle of the circle on the glass, for one that sleeps hanging in the water. */
window.BEDS={
 paludarium:{land:[1.44,-2.56,-.90],water:[-1.54,-2.64,.60,-1.14,1.46]},
 desert:{land:[.52,-1.29,-.56],water:[-.70,-.43,.94]},
 jungle:{land:[1.62,-2.20,.63],water:[1.57,-.46,-.81]},
 tundra:{land:[-1.21,-1.99,-.82],water:[.24,-.12,-.61]},
 volcano:{land:[-1.79,-1.40,1.00],water:[-1.45,-.43,1.36]},
 jurassic:{land:[-.15,-1.61,.55],water:[1.38,-.21,-.98]},
 island:{land:[1.52,-2.45,-.87],water:[-1.77,-.53,-.30]},
 peaks:{land:[1.68,-.98,-.76],water:[-.96,-.46,.58]}};
